import React, { useState, useEffect } from 'react'
import { Search, RefreshCw, Trash2, Mail, Phone, Building2, Calendar, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import api from '../../services/api'
import toast from 'react-hot-toast'
import { useConfirm } from '../../contexts/ConfirmContext'

export default function DemoRequestsContent() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const confirm = useConfirm()

  const fetchRequests = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/admin/demo-requests')
      if (data?.success) {
        setRequests(data.data || [])
      }
    } catch (err) {
      console.error(err)
      toast.error('Erreur lors de la récupération des demandes de démo.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRequests()
  }, [])

  const handleUpdateStatus = async (id, newStatus) => {
    try {
      const { data } = await api.put(`/admin/demo-requests/${id}`, { status: newStatus })
      if (data?.success) {
        setRequests(prev => prev.map(r => r.id === id ? { ...r, status: newStatus } : r))
        toast.success(`Statut mis à jour : ${newStatus === 'completed' ? 'Traité' : 'En attente'}`)
      }
    } catch (err) {
      console.error(err)
      toast.error('Impossible de mettre à jour le statut.')
    }
  }

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Supprimer la demande',
      message: 'Êtes-vous sûr de vouloir supprimer cette demande de démo ? Cette action est irréversible.',
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger'
    })
    if (!ok) return

    try {
      const { data } = await api.delete(`/admin/demo-requests/${id}`)
      if (data?.success) {
        setRequests(prev => prev.filter(r => r.id !== id))
        toast.success('Demande de démo supprimée.')
      }
    } catch (err) {
      console.error(err)
      toast.error('Impossible de supprimer la demande.')
    }
  }

  // Filter requests
  const filteredRequests = requests.filter(r => {
    const matchesSearch = 
      r.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.company?.toLowerCase().includes(searchQuery.toLowerCase())
    
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter
    
    return matchesSearch && matchesStatus
  })

  // Stats calculation
  const totalCount = requests.length
  const pendingCount = requests.filter(r => r.status === 'pending').length
  const completedCount = requests.filter(r => r.status === 'completed').length

  const formatDate = (dateString) => {
    if (!dateString) return '—'
    const date = new Date(dateString)
    return date.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-display font-semibold text-gray-100">Demandes de Démo</h2>
          <p className="text-sm text-gray-500 mt-1">Gérez les demandes de démonstration soumises par les visiteurs de la landing page</p>
        </div>
        <button
          onClick={fetchRequests}
          disabled={loading}
          className="btn-secondary self-start flex items-center justify-center gap-2"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Rafraîchir
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 flex items-center justify-between border-l-4 border-l-blue-500">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Demandes</p>
            <p className="text-2xl font-bold text-gray-100 mt-1">{totalCount}</p>
          </div>
          <Building2 className="w-8 h-8 text-blue-500/20" />
        </div>
        <div className="card p-4 flex items-center justify-between border-l-4 border-l-amber-500">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">En attente</p>
            <p className="text-2xl font-bold text-gray-100 mt-1">{pendingCount}</p>
          </div>
          <Clock className="w-8 h-8 text-amber-500/20" />
        </div>
        <div className="card p-4 flex items-center justify-between border-l-4 border-l-emerald-500">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Traitées</p>
            <p className="text-2xl font-bold text-gray-100 mt-1">{completedCount}</p>
          </div>
          <CheckCircle2 className="w-8 h-8 text-emerald-500/20" />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between bg-zinc-900/30 p-4 rounded-2xl border border-white/[0.03]">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            type="text"
            placeholder="Rechercher par nom, email, entreprise..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50"
          />
        </div>
        {/* Filters */}
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-300 outline-none focus:border-amber-500/50"
          >
            <option value="all">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="completed">Traitée</option>
          </select>
        </div>
      </div>

      {/* Table Container */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
            <p className="text-xs text-gray-500">Chargement des demandes...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="text-center py-16 space-y-2">
            <Mail className="w-10 h-10 text-gray-600 mx-auto" />
            <h3 className="text-sm font-semibold text-gray-400">Aucune demande trouvée</h3>
            <p className="text-xs text-gray-600">Aucune demande ne correspond à vos critères de recherche.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.05] bg-white/[0.02] text-xs font-semibold text-gray-400 uppercase">
                  <th className="p-4">Contact & Entreprise</th>
                  <th className="p-4">Message / Projet</th>
                  <th className="p-4">Date de soumission</th>
                  <th className="p-4">Statut</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.03]">
                {filteredRequests.map(req => (
                  <tr key={req.id} className="hover:bg-white/[0.01] transition-colors group">
                    <td className="p-4 space-y-1.5 vertical-align-top">
                      <div>
                        <p className="font-semibold text-gray-200">{req.name}</p>
                        {req.company && (
                          <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-0.5">
                            <Building2 className="w-3.5 h-3.5 text-gray-500" />
                            <span>{req.company}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col gap-1 text-xs text-gray-400">
                        <a href={`mailto:${req.email}`} className="flex items-center gap-1.5 hover:text-amber-400 transition-colors">
                          <Mail className="w-3.5 h-3.5 text-gray-500" />
                          <span>{req.email}</span>
                        </a>
                        {req.phone && (
                          <a href={`tel:${req.phone}`} className="flex items-center gap-1.5 hover:text-amber-400 transition-colors">
                            <Phone className="w-3.5 h-3.5 text-gray-500" />
                            <span>{req.phone}</span>
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="p-4 max-w-sm whitespace-pre-wrap">
                      <p className="text-gray-300 text-xs leading-relaxed">{req.message || <span className="text-gray-600 italic">Pas de message</span>}</p>
                    </td>
                    <td className="p-4 text-xs text-gray-400">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-gray-500" />
                        <span>{formatDate(req.created_at)}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                        req.status === 'completed'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                      }`}>
                        {req.status === 'completed' ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Traité</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5 animate-pulse" />
                            <span>En attente</span>
                          </>
                        )}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {req.status === 'pending' ? (
                          <button
                            onClick={() => handleUpdateStatus(req.id, 'completed')}
                            className="p-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 transition-colors"
                            title="Marquer comme traité"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleUpdateStatus(req.id, 'pending')}
                            className="p-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 transition-colors"
                            title="Remettre en attente"
                          >
                            <Clock className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(req.id)}
                          className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                          title="Supprimer la demande"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
