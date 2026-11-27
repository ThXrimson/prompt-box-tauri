use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

use flate2::read::ZlibDecoder;

use crate::models::{ApiError, ApiResult, PngMetadata, PngTextChunk};

const SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
const MAX_CHUNK_SIZE: u32 = 64 * 1024 * 1024;
const MAX_TEXT_SIZE: usize = 16 * 1024 * 1024;

pub fn read_png(path: &Path) -> ApiResult<PngMetadata> {
    let file = File::open(path)
        .map_err(|error| ApiError::invalid_param(format!("无法打开图片: {error}")))?;
    let file_size = file.metadata().map(|meta| meta.len()).unwrap_or(0);
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.display().to_string());
    let mut reader = BufReader::new(file);
    parse_png(&mut reader, file_name, file_size)
}

fn parse_png<R: Read + Seek>(
    reader: &mut R,
    file_name: String,
    file_size: u64,
) -> ApiResult<PngMetadata> {
    let mut signature = [0u8; 8];
    reader
        .read_exact(&mut signature)
        .map_err(|_| not_png())?;
    if signature != SIGNATURE {
        return Err(not_png());
    }

    let mut width = None;
    let mut height = None;
    let mut text_chunks = Vec::new();
    let mut saw_ihdr = false;

    loop {
        let mut length_bytes = [0u8; 4];
        if reader.read_exact(&mut length_bytes).is_err() {
            break;
        }
        let length = u32::from_be_bytes(length_bytes);
        let mut type_bytes = [0u8; 4];
        reader
            .read_exact(&mut type_bytes)
            .map_err(|error| ApiError::invalid_param(format!("PNG 数据不完整: {error}")))?;

        let kind = &type_bytes;

        match kind {
            b"IHDR" => {
                if length != 13 {
                    return Err(ApiError::invalid_param("PNG IHDR 数据无效"));
                }
                let mut data = vec![0u8; length as usize];
                reader
                    .read_exact(&mut data)
                    .map_err(|error| ApiError::invalid_param(format!("PNG 数据不完整: {error}")))?;
                width = Some(u32::from_be_bytes(data[0..4].try_into().expect("width")));
                height = Some(u32::from_be_bytes(data[4..8].try_into().expect("height")));
                saw_ihdr = true;
                skip_crc(reader)?;
            }
            b"tEXt" | b"iTXt" | b"zTXt" => {
                // Text metadata is small; skip absurd chunks instead of
                // allocating them. Other chunks (IDAT) are seeked over and
                // may legitimately be larger than this.
                if length > MAX_CHUNK_SIZE {
                    reader
                        .seek(SeekFrom::Current(i64::from(length) + 4))
                        .map_err(|error| {
                            ApiError::invalid_param(format!("PNG 数据不完整: {error}"))
                        })?;
                    continue;
                }
                let mut data = vec![0u8; length as usize];
                reader
                    .read_exact(&mut data)
                    .map_err(|error| ApiError::invalid_param(format!("PNG 数据不完整: {error}")))?;
                if let Some(chunk) = parse_text_chunk(kind, &data) {
                    text_chunks.push(chunk);
                }
                skip_crc(reader)?;
            }
            b"IEND" => break,
            _ => {
                reader
                    .seek(SeekFrom::Current(i64::from(length) + 4))
                    .map_err(|error| ApiError::invalid_param(format!("PNG 数据不完整: {error}")))?;
            }
        }
    }

    if !saw_ihdr {
        return Err(not_png());
    }

    Ok(PngMetadata {
        file_name,
        file_size,
        width: width.unwrap_or(0),
        height: height.unwrap_or(0),
        text_chunks,
    })
}

fn skip_crc<R: Read>(reader: &mut R) -> ApiResult<()> {
    let mut crc = [0u8; 4];
    reader
        .read_exact(&mut crc)
        .map_err(|error| ApiError::invalid_param(format!("PNG 数据不完整: {error}")))
}

fn parse_text_chunk(kind: &[u8; 4], data: &[u8]) -> Option<PngTextChunk> {
    let separator = data.iter().position(|byte| *byte == 0)?;
    let keyword = String::from_utf8_lossy(&data[..separator]).to_string();
    if keyword.is_empty() {
        return None;
    }
    let rest = &data[separator + 1..];

    let text = match kind {
        b"tEXt" => String::from_utf8_lossy(rest).to_string(),
        b"zTXt" => {
            let (&method, compressed) = rest.split_first()?;
            if method != 0 {
                return None;
            }
            let bytes = decompress(compressed)?;
            String::from_utf8_lossy(&bytes).to_string()
        }
        b"iTXt" => parse_itxt(rest)?,
        _ => return None,
    };

    Some(PngTextChunk { keyword, text })
}

fn parse_itxt(rest: &[u8]) -> Option<String> {
    if rest.len() < 2 {
        return None;
    }
    let compressed = rest[0];
    let method = rest[1];
    let mut remainder = &rest[2..];

    let language_end = remainder.iter().position(|byte| *byte == 0)?;
    remainder = &remainder[language_end + 1..];
    let translated_end = remainder.iter().position(|byte| *byte == 0)?;
    remainder = &remainder[translated_end + 1..];

    if compressed == 0 {
        return Some(String::from_utf8_lossy(remainder).to_string());
    }
    if compressed == 1 && method == 0 {
        let bytes = decompress(remainder)?;
        return Some(String::from_utf8_lossy(&bytes).to_string());
    }
    None
}

fn decompress(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = ZlibDecoder::new(data).take(MAX_TEXT_SIZE as u64 + 1);
    let mut output = Vec::new();
    decoder.read_to_end(&mut output).ok()?;
    if output.len() > MAX_TEXT_SIZE {
        return None;
    }
    Some(output)
}

fn not_png() -> ApiError {
    ApiError::invalid_param("不是有效的 PNG 图片")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&(data.len() as u32).to_be_bytes());
        bytes.extend_from_slice(kind);
        bytes.extend_from_slice(data);
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        bytes
    }

    fn png(chunks: Vec<(&[u8; 4], Vec<u8>)>) -> Vec<u8> {
        let mut bytes = SIGNATURE.to_vec();
        for (kind, data) in chunks {
            bytes.extend_from_slice(&chunk(kind, &data));
        }
        bytes.extend_from_slice(&chunk(b"IEND", &[]));
        bytes
    }

    fn parse(bytes: Vec<u8>) -> ApiResult<PngMetadata> {
        parse_png(&mut Cursor::new(bytes), "test.png".to_string(), 0)
    }

    fn ihdr(width: u32, height: u32) -> Vec<u8> {
        let mut data = Vec::new();
        data.extend_from_slice(&width.to_be_bytes());
        data.extend_from_slice(&height.to_be_bytes());
        data.extend_from_slice(&[8, 6, 0, 0, 0]);
        data
    }

    #[test]
    fn reads_a1111_text_parameters() {
        let mut text = b"parameters\0".to_vec();
        text.extend_from_slice(
            "masterpiece, 1girl\nNegative prompt: bad hands\nSteps: 20, Sampler: Euler a"
                .as_bytes(),
        );
        let metadata = parse(png(vec![(b"IHDR", ihdr(512, 768)), (b"tEXt", text)]))
            .expect("parse png");

        assert_eq!(metadata.width, 512);
        assert_eq!(metadata.height, 768);
        assert_eq!(metadata.text_chunks.len(), 1);
        assert_eq!(metadata.text_chunks[0].keyword, "parameters");
        assert!(metadata.text_chunks[0].text.contains("Steps: 20"));
    }

    #[test]
    fn reads_compressed_ztxt_and_itxt() {
        let mut encoder = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        encoder.write_all(b"hello").expect("encode");
        let compressed = encoder.finish().expect("finish");

        let mut ztxt = b"parameters\0".to_vec();
        ztxt.push(0);
        ztxt.extend_from_slice(&compressed);

        let mut itxt = b"prompt\0".to_vec();
        itxt.extend_from_slice(&[0, 0, 0]);
        itxt.push(0);
        itxt.extend_from_slice("comfy".as_bytes());

        let metadata = parse(png(vec![
            (b"IHDR", ihdr(64, 64)),
            (b"zTXt", ztxt),
            (b"iTXt", itxt),
        ]))
        .expect("parse png");

        assert_eq!(metadata.text_chunks[0].text, "hello");
        assert_eq!(metadata.text_chunks[1].keyword, "prompt");
        assert_eq!(metadata.text_chunks[1].text, "comfy");
    }

    #[test]
    fn rejects_non_png_files() {
        let error = parse(b"not a png".to_vec()).unwrap_err();
        assert_eq!(error.code, "INVALID_PARAM");
        assert_eq!(error.message, "不是有效的 PNG 图片");
    }
}
