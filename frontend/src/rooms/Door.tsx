import { useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, say } from '../api'
import { Secret } from '../pieces/bits'
import { DEMO } from '../pieces/demo'
import Glass from '../pieces/Glass'
import { blackPlates } from '../pieces/model'
import { useSession } from '../session'
import { useGuest } from './Front'

export default function Door({ mode }: { mode: 'login' | 'register' }) {
  const { user, setUser, toast, theme } = useSession(), { state } = useLocation(), guest = useGuest()
  const [f, setF] = useState({ name: '', email: '', password: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const up = mode === 'register', shown = useMemo(() => blackPlates(DEMO.example, 'binary'), [])
  // The box opens while the form is filled in.
  const open = [up ? f.name : 'x', f.email.includes('@') ? 'x' : '', f.password.length > 7 ? 'x' : ''].filter(Boolean).length / 3
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const r = up ? await api.register(f.name, f.email, f.password) : await api.login(f.email, f.password)
      setUser(r.user)
      if (up) toast(user?.guest ? 'Account created. Your models are safe.' : 'Account created')
    } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return (
    <div className="door">
      <div className="door-glass"><Glass plates={shown} dark={theme === 'dark'} open={0.12 + open * 0.88} label="A glass box that opens" /><p>This practice loan got a {say(DEMO.example.black.said, 'binary')} chance of default. Inside, every reason has its own plate.</p></div>
      <main><Link to="/" className="name"><img src="/logo.svg" alt="" width="34" height="34" />GlassBox</Link>
        <form onSubmit={(e) => void send(e)}><h1>{up ? 'Create your account' : 'Welcome back'}</h1><p>{up ? <>Already have one? <Link to="/login" state={state}>Sign in</Link></> : <>New here? <Link to="/register" state={state}>Create an account</Link></>}</p>
          {error && <p className="alert" role="alert">{error}</p>}
          {up && <label className="field">Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" maxLength={80} required /></label>}
          <label className="field">Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" required /></label>
          <Secret label="Password" value={f.password} onChange={(password) => setF({ ...f, password })} fresh={up} />
          <button className="btn big" disabled={busy}>{busy ? 'One moment…' : up ? 'Create account' : 'Sign in'}</button>
          {!user && <button type="button" className="plain" onClick={() => void guest.start((state as { from?: string } | null)?.from)} disabled={guest.busy}>Continue without an account</button>}</form></main>
    </div>
  )
}
