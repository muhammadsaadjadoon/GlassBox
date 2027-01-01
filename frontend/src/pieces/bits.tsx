import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, EyeOff, Upload, X } from 'lucide-react'
import type { User } from '../api'

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return <div className="choice" role="group" aria-label={label}>{options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>
}

export function Face({ user, size = 30 }: { user: User; size?: number }) {
  if (user.avatar) return <img className="face" src={user.avatar} alt="" width={size} height={size} />
  return <span className="face" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>{user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
}

/** Built on the browser's own dialog, so focus and Escape work. */
export function Box({ title, onClose, children, bare = false }: { title: string; onClose: () => void; children: ReactNode; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', '') } }, [])
  const close = () => { if (ref.current?.close) ref.current.close(); else onClose() }
  return (
    <dialog ref={ref} className={bare ? 'bare' : ''} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) close() }}>
      {bare ? children : <div className="box"><header><h2>{title}</h2><button type="button" className="icon" onClick={close} aria-label="Close"><X size={18} /></button></header>{children}</div>}
    </dialog>
  )
}

export function Secret({ label, value, onChange, fresh = false }: { label: string; value: string; onChange: (v: string) => void; fresh?: boolean }) {
  const [show, setShow] = useState(false)
  const id = `secret-${label.replaceAll(' ', '-')}`
  return (
    <div className="field"><label htmlFor={id}>{label}</label>
      <div className="secret"><input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={fresh ? 'new-password' : 'current-password'} minLength={fresh ? 8 : undefined} maxLength={200} required />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
      {fresh && <small>At least 8 characters</small>}</div>
  )
}

export function Dropzone({ title, text, button, onFile, busy }: { title: string; text: string; button: string; onFile: (f: File) => void; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f) }}>
      <Upload size={24} strokeWidth={1.6} aria-hidden /><div><h2>{title}</h2><p>{text}</p></div>
      <button type="button" className="btn" onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Reading…' : button}</button>
      <input ref={input} type="file" hidden data-testid="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.parquet,.pq" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
    </div>
  )
}

/** Width of an element, kept up to date. */
export function useWidth<T extends HTMLElement>(start = 700): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(start)
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, w]
}
