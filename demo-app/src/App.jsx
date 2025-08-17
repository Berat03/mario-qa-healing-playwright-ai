import React, { useEffect, useState } from 'react'
import { Routes, Route, Link, useNavigate } from 'react-router-dom'

// Mock API with delays
const api = {
  async login(email, password) {
    await new Promise(r => setTimeout(r, 300))
    return email.length >= 3 && password.length >= 3 ? { user: { email } } : null
  },
  async checkout(card, giftWrap = false) {
    await new Promise(r => setTimeout(r, 500))
    return card.length >= 4 ? { orderId: '12345' } : null
  }
}

function Nav() {
  return (
    <nav style={{ padding: 16, borderBottom: '1px solid #eee', background: '#f8f9fa' }}>
      <Link to="/" style={{ marginRight: 16 }}>Home</Link>
      <Link to="/login" style={{ marginRight: 16 }}>Login</Link>
      <Link to="/dashboard" style={{ marginRight: 16 }}>Dashboard</Link>
      <Link to="/products" style={{ marginRight: 16 }}>Products</Link>
      <Link to="/checkout" style={{ marginRight: 16 }}>Checkout</Link>
      <Link to="/admin" style={{ marginRight: 16 }}>Admin Panel</Link>
    </nav>
  )
}

function Home() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Welcome</h1>
      <p>This is a demo app for AI QA testing.</p>
    </main>
  )
}

function Login({ onAuthed }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const result = await api.login(email, password)
      if (result) {
        onAuthed(result.user)
        navigate('/dashboard')
      } else {
        setError('Invalid credentials')
      }
    } catch (err) {
      setError('Login failed')
    }
    setLoading(false)
  }

  return (
    <main style={{ padding: 16 }}>
      <h1>Login</h1>
      {error && <div role="alert" style={{ color: 'red', marginBottom: 8 }}>{error}</div>}
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <button type="submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}

function Dashboard({ user }) {
  return (
    <main style={{ padding: 16 }}>
      <h1>Dashboard</h1>
      <p>Welcome{user ? `, ${user.email}` : ''}!</p>
    </main>
  )
}

function Products() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Products</h1>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div style={{ border: '1px solid #ddd', padding: 16, borderRadius: 4 }}>
          <h3>Laptop</h3>
          <p>$999</p>
        </div>
        <div style={{ border: '1px solid #ddd', padding: 16, borderRadius: 4 }}>
          <h3>Mouse</h3>
          <p>$29</p>
        </div>
      </div>
    </main>
  )
}

function Checkout({ authed }) {
  const [card, setCard] = useState('')
  const [giftWrap, setGiftWrap] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    if (!authed) {
      setError('Please login first')
      return
    }
    setLoading(true)
    try {
      const result = await api.checkout(card, giftWrap)
      if (result) {
        navigate('/checkout/success')
      } else {
        setError('Payment failed')
      }
    } catch (err) {
      setError('Checkout failed')
    }
    setLoading(false)
  }

  return (
    <main style={{ padding: 16 }}>
      <h1>Checkout</h1>
      {error && <div role="alert" style={{ color: 'red', marginBottom: 8 }}>{error}</div>}
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 8 }}>
          <label htmlFor="card">Card</label>
          <input id="card" value={card} onChange={e => setCard(e.target.value)} />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label>
            <input type="checkbox" checked={giftWrap} onChange={e => setGiftWrap(e.target.checked)} />
            Gift wrap
          </label>
        </div>
        <button type="submit" disabled={loading}>
          {loading ? 'Processing...' : 'Pay now'}
        </button>
      </form>
    </main>
  )
}

function Success() {
  return (
    <main style={{ padding: 16 }}>
      <h1>Order confirmed</h1>
      <p>Thank you for your purchase!</p>
    </main>
  )
}

// Complex Admin Panel Component
function AdminPanel() {
  const [activeTab, setActiveTab] = useState('users')
  const [users, setUsers] = useState([
    { id: 1, name: 'John Doe', email: 'john@example.com', role: 'admin', status: 'active', lastLogin: '2024-01-15' },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com', role: 'user', status: 'inactive', lastLogin: '2024-01-10' },
    { id: 3, name: 'Bob Wilson', email: 'bob@example.com', role: 'moderator', status: 'active', lastLogin: '2024-01-14' },
  ])
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortField, setSortField] = useState('name')
  const [sortDirection, setSortDirection] = useState('asc')
  const [selectedUsers, setSelectedUsers] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [modalType, setModalType] = useState('')
  const [editingUser, setEditingUser] = useState(null)
  const [formData, setFormData] = useState({ name: '', email: '', role: 'user' })
  const [bulkAction, setBulkAction] = useState('')
  const [showBulkConfirm, setShowBulkConfirm] = useState(false)
  const [toast, setToast] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 2
  const [sortComboOpen, setSortComboOpen] = useState(false)
  const [menuRowId, setMenuRowId] = useState(null)

  // Filter and sort users
  const filteredUsers = users
    .filter(user => {
      const matchesSearch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           user.email.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesRole = roleFilter === 'all' || user.role === roleFilter
      const matchesStatus = statusFilter === 'all' || user.status === statusFilter
      return matchesSearch && matchesRole && matchesStatus
    })
    .sort((a, b) => {
      const direction = sortDirection === 'asc' ? 1 : -1
      return a[sortField].localeCompare(b[sortField]) * direction
    })

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const startIdx = (currentPage - 1) * pageSize
  const paginatedUsers = filteredUsers.slice(startIdx, startIdx + pageSize)

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const handleSelectUser = (userId) => {
    setSelectedUsers(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    )
  }

  const handleSelectAll = () => {
    setSelectedUsers(selectedUsers.length === filteredUsers.length ? [] : filteredUsers.map(u => u.id))
  }

  const openEditModal = (user) => {
    setEditingUser(user)
    setFormData({ name: user.name, email: user.email, role: user.role })
    setModalType('edit')
    setShowModal(true)
  }

  const openCreateModal = () => {
    setEditingUser(null)
    setFormData({ name: '', email: '', role: 'user' })
    setModalType('create')
    setShowModal(true)
  }

  const handleSaveUser = () => {
    if (modalType === 'edit') {
      setUsers(prev => prev.map(u => u.id === editingUser.id ? { ...u, ...formData } : u))
      setToast('User updated')
    } else {
      const newUser = {
        id: Math.max(...users.map(u => u.id)) + 1,
        ...formData,
        status: 'active',
        lastLogin: 'Never'
      }
      setUsers(prev => [...prev, newUser])
      setToast('User created')
    }
    setShowModal(false)
    setTimeout(() => setToast(''), 1500)
  }

  const handleBulkAction = () => {
    if (bulkAction === 'delete') {
      setUsers(prev => prev.filter(u => !selectedUsers.includes(u.id)))
    } else if (bulkAction === 'activate') {
      setUsers(prev => prev.map(u => selectedUsers.includes(u.id) ? { ...u, status: 'active' } : u))
    } else if (bulkAction === 'deactivate') {
      setUsers(prev => prev.map(u => selectedUsers.includes(u.id) ? { ...u, status: 'inactive' } : u))
    }
    setSelectedUsers([])
    setBulkAction('')
    setShowBulkConfirm(false)
    setToast('Bulk action applied')
    setTimeout(() => setToast(''), 1500)
  }

  const confirmBulkAction = () => {
    if (!bulkAction || selectedUsers.length === 0) return
    setShowBulkConfirm(true)
  }

  return (
    <div className="admin-panel" style={{ 
      padding: '24px', 
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      backgroundColor: '#f8fafc',
      minHeight: '100vh'
    }}>
      {toast ? (
        <div role="status" aria-live="polite" style={{
          position: 'fixed', right: 16, top: 16, background: '#111827', color: 'white',
          padding: '8px 12px', borderRadius: 6, zIndex: 2000
        }}>{toast}</div>
      ) : null}
      <div style={{ 
        backgroundColor: 'white', 
        borderRadius: '12px', 
        padding: '24px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
      }}>
        <div className="header" style={{ 
          borderBottom: '1px solid #e2e8f0', 
          paddingBottom: '16px', 
          marginBottom: '24px' 
        }}>
          <h1 style={{ 
            fontSize: '28px', 
            fontWeight: '700', 
            color: '#1a202c',
            margin: '0 0 8px 0'
          }}>
            Admin Dashboard
          </h1>
          <p style={{ color: '#64748b', margin: 0 }}>Manage users, settings, and system configuration</p>
        </div>

        {/* Tab Navigation */}
        <div className="tabs" style={{ 
          borderBottom: '1px solid #e2e8f0', 
          marginBottom: '24px' 
        }}>
          {['users', 'settings', 'analytics'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`tab-button ${activeTab === tab ? 'active' : ''}`}
              style={{
                padding: '12px 16px',
                marginRight: '8px',
                border: 'none',
                backgroundColor: activeTab === tab ? '#3b82f6' : 'transparent',
                color: activeTab === tab ? 'white' : '#64748b',
                borderRadius: '6px 6px 0 0',
                cursor: 'pointer',
                fontWeight: '500',
                textTransform: 'capitalize'
              }}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === 'users' && (
          <div className="users-section">
            {/* Filters and Actions Bar */}
            <div className="filters-bar" style={{ 
              display: 'flex', 
              gap: '16px', 
              marginBottom: '24px',
              flexWrap: 'wrap',
              alignItems: 'center'
            }}>
              <div className="search-group" style={{ flex: '1', minWidth: '200px' }}>
                <input
                  type="text"
                  placeholder="🔍 Search users..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                  className="search-input"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '14px'
                  }}
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
                className="filter-select"
                style={{
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  fontSize: '14px'
                }}
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin</option>
                <option value="moderator">Moderator</option>
                <option value="user">User</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="filter-select"
                style={{
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  fontSize: '14px'
                }}
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>

              {/* Custom combobox for sorting */}
              <div
                role="combobox"
                aria-expanded={sortComboOpen}
                aria-haspopup="listbox"
                tabIndex={0}
                onClick={() => setSortComboOpen(!sortComboOpen)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSortComboOpen(!sortComboOpen) }}
                style={{
                  minWidth: 180,
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  position: 'relative',
                  background: 'white'
                }}
              >
                Sort by: {sortField}
                {sortComboOpen ? (
                  <div role="listbox" aria-label="Sort options" style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e5e7eb', borderRadius: 6, marginTop: 6, zIndex: 100 }}>
                    {['name','email','role','status','lastLogin'].map(opt => (
                      <div
                        key={opt}
                        role="option"
                        aria-selected={sortField === opt}
                        onClick={() => { setSortField(opt); setSortComboOpen(false); setPage(1); }}
                        style={{ padding: '8px 10px', background: sortField === opt ? '#eff6ff' : 'white', cursor: 'pointer' }}
                      >{opt}</div>
                    ))}
                  </div>
                ) : null}
              </div>

              <button
                onClick={openCreateModal}
                className="create-button"
                style={{
                  padding: '10px 16px',
                  backgroundColor: '#10b981',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                ➕ Add User
              </button>
            </div>

            {/* Bulk Actions */}
            {selectedUsers.length > 0 && (
              <div className="bulk-actions" style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '6px',
                padding: '12px 16px',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px'
              }}>
                <span style={{ fontSize: '14px', color: '#1e40af' }}>
                  {selectedUsers.length} user(s) selected
                </span>
                <select
                  value={bulkAction}
                  onChange={(e) => setBulkAction(e.target.value)}
                  style={{
                    padding: '6px 8px',
                    border: '1px solid #bfdbfe',
                    borderRadius: '4px',
                    fontSize: '14px'
                  }}
                >
                  <option value="">Choose action...</option>
                  <option value="activate">Activate</option>
                  <option value="deactivate">Deactivate</option>
                  <option value="delete">Delete</option>
                </select>
                <button
                  onClick={confirmBulkAction}
                  disabled={!bulkAction}
                  className="bulk-apply-button"
                  style={{
                    padding: '6px 12px',
                    backgroundColor: bulkAction ? '#3b82f6' : '#9ca3af',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: bulkAction ? 'pointer' : 'not-allowed',
                    fontSize: '14px'
                  }}
                >
                  Apply
                </button>
              </div>
            )}

            {/* Users Table */}
            <div className="table-container" style={{ 
              border: '1px solid #e2e8f0', 
              borderRadius: '8px', 
              overflow: 'hidden' 
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ backgroundColor: '#f8fafc' }}>
                  <tr>
                    <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                      <input
                        type="checkbox"
                        checked={selectedUsers.length === filteredUsers.length && filteredUsers.length > 0}
                        onChange={handleSelectAll}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    {['name', 'email', 'role', 'status', 'lastLogin'].map(field => (
                      <th 
                        key={field}
                        onClick={() => handleSort(field)}
                        style={{ 
                          padding: '12px', 
                          textAlign: 'left', 
                          borderBottom: '1px solid #e2e8f0',
                          cursor: 'pointer',
                          fontWeight: '600',
                          color: '#374151',
                          textTransform: 'capitalize',
                          position: 'relative'
                        }}
                      >
                        {field.replace(/([A-Z])/g, ' $1')}
                        {sortField === field && (
                          <span style={{ marginLeft: '4px' }}>
                            {sortDirection === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </th>
                    ))}
                    <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #e2e8f0' }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.map((user, index) => (
                    <tr 
                      key={user.id}
                      style={{ 
                        backgroundColor: index % 2 === 0 ? 'white' : '#f9fafb',
                        borderBottom: '1px solid #f3f4f6'
                      }}
                    >
                      <td style={{ padding: '12px' }}>
                        <input
                          type="checkbox"
                          checked={selectedUsers.includes(user.id)}
                          onChange={() => handleSelectUser(user.id)}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
                      <td style={{ padding: '12px', fontWeight: '500' }}>{user.name}</td>
                      <td style={{ padding: '12px', color: '#64748b' }}>{user.email}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '4px 8px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: '500',
                          backgroundColor: user.role === 'admin' ? '#fee2e2' : user.role === 'moderator' ? '#fef3c7' : '#e0f2fe',
                          color: user.role === 'admin' ? '#dc2626' : user.role === 'moderator' ? '#d97706' : '#0369a1'
                        }}>
                          {user.role}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '4px 8px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: '500',
                          backgroundColor: user.status === 'active' ? '#dcfce7' : '#fee2e2',
                          color: user.status === 'active' ? '#16a34a' : '#dc2626'
                        }}>
                          {user.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px', color: '#64748b', fontSize: '14px' }}>{user.lastLogin}</td>
                      <td style={{ padding: '12px', textAlign: 'center', position: 'relative' }}>
                        <button
                          onClick={() => openEditModal(user)}
                          className="edit-button"
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#3b82f6',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px',
                            marginRight: '4px'
                          }}
                        >
                          ✏️ Edit
                        </button>
                        <button
                          aria-label="More actions"
                          onClick={() => setMenuRowId(menuRowId === user.id ? null : user.id)}
                          style={{ padding: '6px 8px', border: '1px solid #e5e7eb', background: 'white', borderRadius: 4, cursor: 'pointer' }}
                        >⋮</button>
                        {menuRowId === user.id ? (
                          <div role="menu" aria-label="Row actions" style={{ position: 'absolute', right: 8, top: '100%', background: 'white', border: '1px solid #e5e7eb', borderRadius: 6, marginTop: 6, zIndex: 50 }}>
                            <div role="menuitem" tabIndex={0} onClick={() => { setUsers(prev => prev.map(u => u.id === user.id ? { ...u, status: 'inactive' } : u)); setMenuRowId(null); setToast('User deactivated'); setTimeout(()=>setToast(''), 1500); }} style={{ padding: '8px 12px', cursor: 'pointer' }}>Deactivate</div>
                            <div role="menuitem" tabIndex={0} onClick={() => { setUsers(prev => prev.filter(u => u.id !== user.id)); setMenuRowId(null); setToast('User deleted'); setTimeout(()=>setToast(''), 1500); }} style={{ padding: '8px 12px', cursor: 'pointer' }}>Delete</div>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
              <div style={{ color: '#6b7280', fontSize: 14 }}>Page {currentPage} of {totalPages}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={currentPage <= 1} style={{ padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 4, background: 'white' }}>Previous</button>
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages} style={{ padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 4, background: 'white' }}>Next</button>
              </div>
            </div>

            {filteredUsers.length === 0 && (
              <div style={{ 
                textAlign: 'center', 
                padding: '48px', 
                color: '#64748b' 
              }}>
                <div style={{ fontSize: '48px', marginBottom: '16px' }}>👥</div>
                <h3>No users found</h3>
                <p>Try adjusting your search or filter criteria</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="settings-section">
            <h2 style={{ marginBottom: '24px', color: '#374151' }}>System Settings</h2>
            <div style={{ display: 'grid', gap: '24px', maxWidth: '600px' }}>
              <div className="setting-group">
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500' }}>
                  Site Name
                </label>
                <input 
                  type="text" 
                  defaultValue="Admin Dashboard"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px'
                  }}
                />
              </div>
              <div className="setting-group">
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500' }}>
                  <input type="checkbox" defaultChecked style={{ marginRight: '8px' }} />
                  Enable email notifications
                </label>
              </div>
              <button
                className="save-settings-btn"
                style={{
                  padding: '12px 24px',
                  backgroundColor: '#10b981',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '500',
                  width: 'fit-content'
                }}
              >
                💾 Save Settings
              </button>
            </div>
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="analytics-section">
            <h2 style={{ marginBottom: '24px', color: '#374151' }}>Analytics Overview</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '24px' }}>
              {[
                { title: 'Total Users', value: '1,234', change: '+12%', color: '#10b981' },
                { title: 'Active Sessions', value: '89', change: '+5%', color: '#3b82f6' },
                { title: 'Revenue', value: '$45,678', change: '+23%', color: '#8b5cf6' },
                { title: 'Conversion Rate', value: '3.2%', change: '-2%', color: '#ef4444' }
              ].map((metric, index) => (
                <div 
                  key={index}
                  style={{
                    backgroundColor: 'white',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '20px',
                    textAlign: 'center'
                  }}
                >
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#64748b', textTransform: 'uppercase' }}>
                    {metric.title}
                  </h3>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#1a202c', marginBottom: '4px' }}>
                    {metric.value}
                  </div>
                  <span style={{ color: metric.change.startsWith('+') ? '#10b981' : '#ef4444', fontSize: '14px' }}>
                    {metric.change}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit/Create User Modal */}
      {showModal && (
        <div 
          className="modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
        >
          <div 
            className="modal-content"
            style={{
              backgroundColor: 'white',
              borderRadius: '12px',
              padding: '24px',
              width: '100%',
              maxWidth: '500px',
              margin: '16px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ margin: 0, color: '#374151' }}>
                {modalType === 'edit' ? 'Edit User' : 'Create New User'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="modal-close-btn"
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '24px',
                  cursor: 'pointer',
                  color: '#64748b',
                  padding: '0',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ×
              </button>
            </div>

            <div style={{ display: 'grid', gap: '16px', marginBottom: '24px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500' }}>Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Enter user name"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '14px'
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500' }}>Email</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="Enter email address"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '14px'
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500' }}>Role</label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '14px'
                  }}
                >
                  <option value="user">User</option>
                  <option value="moderator">Moderator</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowModal(false)}
                className="cancel-btn"
                style={{
                  padding: '10px 16px',
                  border: '1px solid #d1d5db',
                  backgroundColor: 'white',
                  color: '#374151',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveUser}
                className="save-user-btn"
                style={{
                  padding: '10px 16px',
                  backgroundColor: '#3b82f6',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                {modalType === 'edit' ? 'Update User' : 'Create User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Action Confirmation Modal */}
      {showBulkConfirm && (
        <div 
          className="modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
        >
          <div 
            className="modal-content"
            style={{
              backgroundColor: 'white',
              borderRadius: '12px',
              padding: '24px',
              width: '100%',
              maxWidth: '400px',
              margin: '16px',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '48px', marginBottom: '16px' }}>⚠️</div>
            <h3 style={{ margin: '0 0 12px 0', color: '#374151' }}>Confirm Bulk Action</h3>
            <p style={{ margin: '0 0 24px 0', color: '#64748b' }}>
              Are you sure you want to {bulkAction} {selectedUsers.length} user(s)?
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                onClick={() => setShowBulkConfirm(false)}
                style={{
                  padding: '10px 16px',
                  border: '1px solid #d1d5db',
                  backgroundColor: 'white',
                  color: '#374151',
                  borderRadius: '6px',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleBulkAction}
                className="confirm-bulk-btn"
                style={{
                  padding: '10px 16px',
                  backgroundColor: '#ef4444',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer'
                }}
              >
                Confirm {bulkAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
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
        <Route path="/admin" element={<AdminPanel />} />
      </Routes>
    </div>
  )
} 