import React, { useEffect, useState } from 'react'
import { Routes, Route, Link, useNavigate } from 'react-router-dom'

// Fake API with small delays (deterministic)
const delay = (ms) => new Promise(r => setTimeout(r, ms))
const api = {
  async login(email, password) {
    await delay(150)
    if (email === 'user@example.com' && password === 'password123') {
      return { ok: true, user: { email } }
    }
    return { ok: false, error: 'Invalid credentials' }
  },
  async pay(card) {
    await delay(150)
    if (card && card.length >= 8) return { ok: true }
    return { ok: false, error: 'Card declined' }
  }
}

function Nav() {
  return (
    <nav style={{ display: 'flex', gap: 12, padding: 12, borderBottom: '1px solid #ddd' }}>
      <Link to="/">Home</Link>
      <Link to="/login">Login</Link>
      <Link to="/products">Products</Link>
      <Link to="/checkout">Checkout</Link>
      <Link to="/profile">Profile</Link>
      <Link to="/modal">Modal</Link>
      <Link to="/bare">Bare</Link>
      <Link to="/weird">Weird</Link>
    </nav>
  )
}

function Home() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Welcome</h1>
      <p>AI QA Demo App</p>
    </main>
  )
}

function Login({ onAuthed }) {
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await api.login(email, password)
    setLoading(false)
    if (res.ok) {
      onAuthed(res.user)
      nav('/dashboard')
    } else {
      setError(res.error)
    }
  }

  return (
    <main style={{ padding: 16 }}>
      <h1>Login</h1>
      {error ? <div role="alert" style={{ color: 'crimson' }}>{error}</div> : null}
      <form onSubmit={submit}>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="email">Email</label><br />
          <input id="email" aria-label="Email" value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="password">Password</label><br />
          <input id="password" aria-label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <button type="submit" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  )
}

function Dashboard({ user }) {
  return (
    <main style={{ padding: 16 }}>
      <h1>Dashboard</h1>
      <p>Welcome, {user?.email}</p>
      <Link to="/checkout">Go to Checkout</Link>
    </main>
  )
}

function Products() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Products</h1>
      <ul>
        <li>Demo Product</li>
      </ul>
    </main>
  )
}

function Checkout({ authed }) {
  const nav = useNavigate()
  const [card, setCard] = useState('')
  const [giftWrap, setGiftWrap] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // Redirect to login if not authed
    if (!authed) nav('/login')
  }, [authed])

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const res = await api.pay(card)
    setLoading(false)
    if (res.ok) nav('/checkout/success')
    else setError(res.error)
  }

  return (
    <main style={{ padding: 16 }}>
      <h1>Checkout</h1>
      {error ? <div role="alert" style={{ color: 'crimson' }}>{error}</div> : null}
      <form onSubmit={submit}>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="card">Card</label><br />
          <input id="card" aria-label="Card" value={card} onChange={e => setCard(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>
            <input type="checkbox" checked={giftWrap} onChange={e => setGiftWrap(e.target.checked)} />
            {' '}Gift wrap
          </label>
        </div>
        <button type="submit" disabled={loading}>{loading ? 'Processing…' : 'Pay now'}</button>
      </form>
    </main>
  )
}

function Success() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Order confirmed</h1>
      <p>Thank you for your purchase.</p>
      <Link to="/">Back to Home</Link>
    </main>
  )
}

// Edge case pages
function Profile() {
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  function save() {
    setMsg('Profile saved')
  }
  return (
    <main style={{ padding: 16 }}>
      <h1>Profile</h1>
      {msg ? <div role="alert" style={{ color: 'green' }}>{msg}</div> : null}
      <div style={{ marginBottom: 8 }}>
        {/* Unlabeled input: only placeholder */}
        <input placeholder="Your name" value={name} onChange={e => setName(e.target.value)} />
      </div>
      {/* Icon-only save button without label */}
      <button onClick={save}>💾</button>
    </main>
  )
}

function ModalDemo() {
  const [open, setOpen] = useState(false)
  const [closedMsg, setClosedMsg] = useState('')
  return (
    <main style={{ padding: 16 }}>
      <h1>Modal</h1>
      {closedMsg ? <div role="status">{closedMsg}</div> : null}
      <button onClick={() => setOpen(true)}>Open modal</button>
      {open ? (
        <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)' }}>
          <div style={{ background: '#fff', padding: 16, margin: '10% auto', maxWidth: 360 }}>
            <h2>Confirm action</h2>
            <p>Are you sure?</p>
            {/* Close button with only an icon */}
            <button onClick={() => { setOpen(false); setClosedMsg('Modal closed') }}>×</button>
          </div>
        </div>
      ) : null}
    </main>
  )
}

function BareLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  function submit(e) {
    e.preventDefault()
    if (email.length >= 3 && password.length >= 3) setMsg('Bare login ok')
    else setMsg('Error')
  }
  return (
    <main style={{ padding: 16 }}>
      <h1>Bare Login</h1>
      {msg ? <div role="alert">{msg}</div> : null}
      <form onSubmit={submit}>
        {/* Inputs with only placeholders, no label/aria-label */}
        <div style={{ marginBottom: 8 }}>
          <input placeholder="email" value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <input placeholder="password" type="password" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        {/* Submit with only icon text */}
        <button type="submit">→</button>
      </form>
    </main>
  )
}

function WeirdForm() {
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)
  return (
    <main style={{ padding: 16 }}>
      <h1>Weird Form</h1>
      {saved ? <div role="alert">Saved</div> : null}
      {/* Input with only name attribute */}
      <div style={{ marginBottom: 8 }}>
        <input name="qty" value={qty} onChange={e => setQty(e.target.value)} />
      </div>
      {/* Input with only class, no placeholder/name/label */}
      <div style={{ marginBottom: 8 }}>
        <input className="note-field" value={note} onChange={e => setNote(e.target.value)} />
      </div>
      {/* Clickable span with minimal visible text */}
      <span onClick={() => setSaved(true)} style={{ cursor: 'pointer', padding: '6px 10px', border: '1px solid #ddd', borderRadius: 4 }}>OK</span>
    </main>
  )
}

export default function App() {
  const [user, setUser] = useState(null)

  return (
    <div>
      <Nav />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login onAuthed={setUser} />} />
        <Route path="/dashboard" element={<Dashboard user={user} />} />
        <Route path="/products" element={<Products />} />
        <Route path="/checkout" element={<Checkout authed={!!user} />} />
        <Route path="/checkout/success" element={<Success />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/modal" element={<ModalDemo />} />
        <Route path="/bare" element={<BareLogin />} />
        <Route path="/weird" element={<WeirdForm />} />
      </Routes>
    </div>
  )
} 