import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, many } from '../api'
import { Box, Choice, Face, Secret } from '../pieces/bits'
import { useSession } from '../session'

/** Cut the picture to a small square in the browser, so only a small file is sent. */
async function square(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const n = Math.min(img.width, img.height), c = document.createElement('canvas')
  c.width = c.height = 320
  c.getContext('2d')!.drawImage(img, (img.width - n) / 2, Math.max(0, (img.height - n) / 5), n, n, 0, 0, 320, 320)
  return c.toDataURL('image/jpeg', 0.88)
}

export default function Settings() {
  const { user, setUser, toast, theme, setTheme, studies } = useSession()
  const navigate = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(user?.name ?? '')
  const [role, setRole] = useState(user?.role ?? '')
  const [pw, setPw] = useState({ current: '', next: '' })
  const [pwError, setPwError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [confirm, setConfirm] = useState('')
  if (!user) return null
  const save = async (body: { name?: string; role?: string; avatar?: string }, text: string) => { try { setUser((await api.profile(body)).user); toast(text) } catch (e) { toast((e as Error).message, true) } }
  const picture = async (f: File | undefined) => {
    if (!f) return
    let url = ''
    try { url = await square(f) } catch { toast('This picture could not be read. Choose a PNG or JPG.', true); return }
    await save({ avatar: url }, 'Picture saved')
  }
  const password = async (e: FormEvent) => {
    e.preventDefault(); setPwError('')
    try { await api.password(pw.current, pw.next); setPw({ current: '', next: '' }); toast('Password changed. Other devices were signed out.') } catch (x) { setPwError((x as Error).message) }
  }
  const remove = async () => { try { await api.deleteAccount(confirm); navigate('/'); setUser(null); toast('Your account and files were deleted') } catch (e) { toast((e as Error).message, true) } }
  return (
    <div className="settings"><h1>Settings</h1>
      <section><div><h2>Profile</h2><p>How you appear in reports.</p></div><div><div className="picture"><Face user={user} size={76} /><div className="row"><button className="btn ghost" onClick={() => file.current?.click()}>{user.avatar ? 'Change picture' : 'Add a picture'}</button>{user.avatar && <button className="plain" onClick={() => void save({ avatar: '' }, 'Picture removed')}>Remove</button>}</div><input ref={file} type="file" hidden data-testid="avatar" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void picture(e.target.files?.[0]); e.target.value = '' }} /></div>
        <form className="pair" onSubmit={(e) => { e.preventDefault(); void save({ name, role }, 'Profile saved') }}><label className="field">Name<input value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} /></label><label className="field">Role<input value={role} maxLength={80} placeholder="Such as AI Engineer" onChange={(e) => setRole(e.target.value)} /></label><button className="btn" disabled={!name.trim() || (name === user.name && role === user.role)}>Save profile</button></form></div></section>
      {user.guest ? <section><div><h2>Keep your work</h2><p>A guest workspace is deleted after three days.</p></div><div><Link className="btn" to="/register">Create account</Link></div></section>
        : <section><div><h2>Password</h2><p>Changing it signs out your other devices.</p></div><div><form className="pair" onSubmit={(e) => void password(e)}>{pwError && <p className="alert" role="alert">{pwError}</p>}<Secret label="Current password" value={pw.current} onChange={(current) => setPw({ ...pw, current })} /><Secret label="New password" value={pw.next} onChange={(next) => setPw({ ...pw, next })} fresh /><button className="btn" disabled={!pw.current || !pw.next}>Change password</button></form></div></section>}
      <section><div><h2>Appearance</h2><p>Saved on this computer.</p></div><div><Choice label="Theme" value={theme} onChange={setTheme} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div></section>
      <section><div><h2>Account</h2><p>{user.guest ? 'Guest' : user.email}, {many(studies.length, 'model')} since {new Date(user.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p></div><div><button className="btn danger" onClick={() => setLeaving(true)}>Delete account</button></div></section>
      {leaving && <Box title="Delete everything?" onClose={() => setLeaving(false)}><p>{many(studies.length, 'model')} and all uploaded files are removed from this computer. This cannot be undone.</p>{!user.guest && <Secret label="Your password" value={confirm} onChange={setConfirm} />}<button className="btn danger" disabled={!user.guest && !confirm} onClick={() => void remove()}>Delete account</button></Box>}
    </div>
  )
}
