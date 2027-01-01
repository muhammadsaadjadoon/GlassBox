import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Moon, Plus, Settings, Sun } from 'lucide-react'
import { api } from '../api'
import { useSession } from '../session'
import { Face } from './bits'

/** A menu that closes on a click outside and on Escape. */
function Menu({ label, face, children }: { label: string; face: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null), { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', off)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', off) }
  }, [open])
  return <div className="menu" ref={ref}><button type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)}>{face}</button>{open && <div className="menu-list">{children}</div>}</div>
}

export default function Frame() {
  const { user, setUser, theme, setTheme, studies } = useSession(), { pathname } = useLocation(), navigate = useNavigate()
  const now = studies.find((s) => pathname === `/app/models/${s.id}`)
  const leave = async () => { await api.logout().catch(() => undefined); navigate('/'); setUser(null) }
  return (
    <div className="frame">
      <a className="skip" href="#main">Skip to content</a>
      <header className="bar">
        <Link to="/app" className="name"><img src="/logo.svg" alt="" width="30" height="30" />GlassBox</Link>
        {studies.length > 0 && <Menu label="Switch model" face={<><span>{now?.name ?? 'Open a model'}</span><ChevronDown size={15} aria-hidden /></>}>{studies.slice(0, 9).map((s) => <Link key={s.id} to={`/app/models/${s.id}`} className={s.id === now?.id ? 'on' : ''}><b>{s.name}</b><small>{s.status === 'done' ? s.summary?.title : s.status === 'running' ? 'Working on it' : 'Did not finish'}</small></Link>)}{studies.length > 9 && <Link to="/app">All models</Link>}</Menu>}
        <nav aria-label="Main"><NavLink to="/app" end>Models</NavLink><NavLink to="/app/case-study">Case study</NavLink><NavLink to="/app/guide">Guide</NavLink></nav>
        <Link to="/app/new" className="btn"><Plus size={16} aria-hidden /><span>New model</span></Link>
        {user && <Menu label="Your account" face={<Face user={user} />}><div className="who"><b>{user.name}</b><small>{user.guest ? 'Guest workspace, kept for three days' : user.email}</small></div>{user.guest && <Link to="/register">Create an account</Link>}<Link to="/app/settings"><Settings size={15} aria-hidden />Settings</Link><button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}{theme === 'dark' ? 'Light colours' : 'Dark colours'}</button><button type="button" onClick={() => void leave()}><LogOut size={15} aria-hidden />Sign out</button></Menu>}
      </header>
      <main id="main"><Outlet /></main>
      <footer className="base"><span>© 2027 Muhammad Saad Jadoon. All rights reserved.</span><span>Files stay on this computer</span></footer>
    </div>
  )
}
