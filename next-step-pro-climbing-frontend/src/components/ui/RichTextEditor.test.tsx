import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RichTextEditor } from './RichTextEditor'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

/** The editor is controlled, so a preview of `value` is only honest with a real owner of it. */
function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <RichTextEditor value={value} onChange={setValue} rows={4} placeholder="pisz" />
}

const previewButton = () => screen.getByRole('button', { pressed: false })
const editButton = () => screen.getByRole('button', { pressed: true })

describe('RichTextEditor — preview', () => {
  it('should start on the writing side, where the markers stay literal', () => {
    render(<Harness initial="**mocno**" />)
    expect(screen.getByPlaceholderText('pisz')).toHaveValue('**mocno**')
    expect(document.querySelector('strong')).toBeNull()
  })

  it('should render the markers once previewing, which is the whole point', async () => {
    const user = userEvent.setup()
    render(<Harness initial={'## Rozgrzewka\n- **mocno**'} />)

    await user.click(previewButton())

    expect(document.querySelector('h4')).toBeInTheDocument()
    expect(document.querySelector('li strong')).toBeInTheDocument()
    // the textarea is replaced, not merely hidden — no second copy to get out of step
    expect(screen.queryByPlaceholderText('pisz')).toBeNull()
  })

  it('should come back to the text unchanged', async () => {
    const user = userEvent.setup()
    render(<Harness initial="**mocno**" />)

    await user.click(previewButton())
    await user.click(editButton())

    expect(screen.getByPlaceholderText('pisz')).toHaveValue('**mocno**')
  })

  it('should show what was just typed, not a stale copy', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByPlaceholderText('pisz'))
    await user.keyboard('## Nowy')
    await user.click(previewButton())

    expect(screen.getByText('Nowy')).toBeInTheDocument()
  })

  // Formatting acts on a selection in the textarea; with no textarea there is nothing to act on,
  // and a button that silently does nothing is worse than one that says it cannot
  it('should disable the formatting buttons while previewing', async () => {
    const user = userEvent.setup()
    render(<Harness initial="tekst" />)

    await user.click(previewButton())

    expect(screen.getByLabelText('richText.bold')).toBeDisabled()
    expect(screen.getByLabelText('richText.heading')).toBeDisabled()
  })

  it('should say so rather than show an empty box when there is nothing to preview', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(previewButton())

    expect(screen.getByText('richText.previewEmpty')).toBeInTheDocument()
  })
})

// jsdom lays nothing out, so the content height and the field's place on screen are stood in for.
describe('RichTextEditor — auto-grow (the chat composer)', () => {
  function GrowHarness({ autoGrow }: { autoGrow: boolean }) {
    const [value, setValue] = useState('')
    return <RichTextEditor value={value} onChange={setValue} rows={6} placeholder="pisz" autoGrow={autoGrow} />
  }

  function standIn(contentHeight: number, fieldBottom: number) {
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(contentHeight)
    vi.spyOn(HTMLTextAreaElement.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: fieldBottom } as DOMRect)
    return vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  }

  it('sizes the field to its text, so a new line never hides under the edge', async () => {
    const user = userEvent.setup()
    standIn(240, 100)
    render(<GrowHarness autoGrow />)

    await user.type(screen.getByPlaceholderText('pisz'), 'a')

    expect(screen.getByPlaceholderText('pisz').style.height).toBe('240px')
    vi.restoreAllMocks()
  })

  it('brings the line being written back on screen when the grown field reaches below it', async () => {
    const user = userEvent.setup()
    const scrollBy = standIn(240, window.innerHeight + 50)
    render(<GrowHarness autoGrow />)

    await user.type(screen.getByPlaceholderText('pisz'), 'a')

    expect(scrollBy).toHaveBeenCalledWith(0, 58)
    vi.restoreAllMocks()
  })

  it('leaves a fixed field alone where the option is off (articles, plans)', async () => {
    const user = userEvent.setup()
    const scrollBy = standIn(240, window.innerHeight + 50)
    render(<GrowHarness autoGrow={false} />)

    await user.type(screen.getByPlaceholderText('pisz'), 'a')

    expect(screen.getByPlaceholderText('pisz').style.height).toBe('')
    expect(scrollBy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})

/* The chat: Enter is a new line (lists carry on with it), Ctrl/⌘+Enter sends. Sending goes through
   the form's own submit, so the same guards apply as to the button (empty draft, send in flight). */
describe('RichTextEditor — send shortcut', () => {
  function FormHarness({ onSubmit, submitOnModEnter }: { onSubmit: () => void; submitOnModEnter: boolean }) {
    const [value, setValue] = useState('')
    return (
      <form onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
        <RichTextEditor value={value} onChange={setValue} rows={4} placeholder="pisz"
          submitOnModEnter={submitOnModEnter} />
      </form>
    )
  }

  it('should submit the form on Ctrl+Enter and on ⌘+Enter, and never on Enter alone', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<FormHarness onSubmit={onSubmit} submitOnModEnter />)
    const field = screen.getByPlaceholderText('pisz')

    await user.type(field, 'Dzień dobry{Enter}mam pytanie')
    expect(field).toHaveValue('Dzień dobry\nmam pytanie')
    expect(onSubmit).not.toHaveBeenCalled()

    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await user.keyboard('{Meta>}{Enter}{/Meta}')
    expect(onSubmit).toHaveBeenCalledTimes(2)
    // the shortcut adds no line of its own
    expect(field).toHaveValue('Dzień dobry\nmam pytanie')
  })

  it('should leave the shortcut alone in fields that are not for sending', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<FormHarness onSubmit={onSubmit} submitOnModEnter={false} />)

    await user.type(screen.getByPlaceholderText('pisz'), 'Opis kursu')
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('should name the shortcut under a sending field only', () => {
    const { unmount } = render(<FormHarness onSubmit={vi.fn()} submitOnModEnter />)
    expect(screen.getByText('sendShortcut.hint')).toBeInTheDocument()
    unmount()

    render(<FormHarness onSubmit={vi.fn()} submitOnModEnter={false} />)
    expect(screen.queryByText('sendShortcut.hint')).toBeNull()
  })
})
