import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Pagination } from './pagination'

let root: Root | undefined
let container: HTMLDivElement | undefined

async function renderPagination(page: number, pageCount: number) {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const onChange = vi.fn()
  await act(async () => {
    root!.render(<Pagination page={page} pageCount={pageCount} onChange={onChange} size="default" />)
  })
  return { onChange, pages: Array.from(container.querySelectorAll('button[aria-label^="第"]'), (node) => node.textContent) }
}

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
})

describe('pagination navigation', () => {
  it('hides unnecessary navigation for a single page or no pages', async () => {
    await renderPagination(1, 1)
    expect(container!.querySelector('nav')).toBeNull()
    await act(async () => root!.render(<Pagination page={1} pageCount={0} onChange={() => {}} />))
    expect(container!.querySelector('nav')).toBeNull()
  })

  it('shows every page for a short result set and marks the current page', async () => {
    const { pages, onChange } = await renderPagination(2, 3)
    expect(pages).toEqual(['1', '2', '3'])
    expect(container!.querySelector('[aria-current="page"]')?.textContent).toBe('2')
    await act(async () => (container!.querySelector('[aria-current="page"]') as HTMLButtonElement).click())
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => (container!.querySelector('[aria-label="下一页"]') as HTMLButtonElement).click())
    expect(onChange).toHaveBeenCalledWith(3)
  })

  it('keeps a full page window near the beginning and disables previous navigation', async () => {
    const { pages, onChange } = await renderPagination(1, 20)
    expect(pages).toEqual(['1', '2', '3', '4', '5', '20'])
    const previous = container!.querySelector('[aria-label="上一页"]') as HTMLButtonElement
    expect(previous.disabled).toBe(true)
    previous.click()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('keeps first, last and neighbouring pages in the middle', async () => {
    const { pages, onChange } = await renderPagination(10, 20)
    expect(pages).toEqual(['1', '9', '10', '11', '20'])
    await act(async () => (container!.querySelector('[aria-label="第 20 页"]') as HTMLButtonElement).click())
    expect(onChange).toHaveBeenCalledWith(20)
  })

  it('keeps a full page window near the end and disables next navigation', async () => {
    const { pages, onChange } = await renderPagination(20, 20)
    expect(pages).toEqual(['1', '16', '17', '18', '19', '20'])
    const next = container!.querySelector('[aria-label="下一页"]') as HTMLButtonElement
    expect(next.disabled).toBe(true)
    next.click()
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => (container!.querySelector('[aria-label="上一页"]') as HTMLButtonElement).click())
    expect(onChange).toHaveBeenCalledWith(19)
  })
})
