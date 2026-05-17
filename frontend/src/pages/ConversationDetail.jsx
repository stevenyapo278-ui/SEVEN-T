import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useConfirm } from '../contexts/ConfirmContext'
import { useSocketStatus } from '../services/socket'
import api, { sendToConversation, getNewConversationMessages, syncMessages, getMessagesWithPagination, deleteMessages, markConversationRead } from '../services/api'
import { usePageTitle } from '../hooks/usePageTitle'
import { useTheme } from '../contexts/ThemeContext'
import { useConversationSocket } from '../hooks/useConversationSocket'
import Breadcrumbs from '../components/Breadcrumbs'
import { ArrowLeft, User, Bot, Phone, Calendar, Send, RefreshCw, Loader2, Edit2, Check, X, UserCircle, UserCheck, Sparkles, FileDown, Trash2, Square, CheckSquare, ShoppingCart, Package, Play, Pause, Volume2, Mic, Download, Paperclip, Image } from 'lucide-react'
import toast from 'react-hot-toast'

// Cache for profile pictures (shared across all ProfileAvatar instances)
const profilePicCache = new Map()

// WhatsApp Business Catalog Order Card
function OrderMessageCard({ content, isDark }) {
  let order = null
  try { order = JSON.parse(content) } catch { return <p className="text-sm italic text-gray-400">{content}</p> }
  
  const total = order.totalAmount 
    ? `${Number(order.totalAmount).toLocaleString('fr-FR')} ${order.currency}`
    : 'N/A'

  return (
    <div className={`rounded-2xl overflow-hidden border w-full max-w-xs ${
      isDark ? 'bg-space-800 border-space-600' : 'bg-white border-gray-200 shadow-md'
    }`}>
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 bg-[#128C7E] text-white">
        <ShoppingCart className="w-4 h-4" />
        <span className="text-sm font-bold">Commande via le catalogue</span>
      </div>
      
      {/* Products */}
      {order.products?.length > 0 ? (
        <div className="px-4 pt-3 pb-2 space-y-2">
          {order.products.map((p, i) => (
            <div key={i} className="flex items-center gap-3">
              {p.imageUrl ? (
                <img src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
              ) : (
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  isDark ? 'bg-space-700' : 'bg-gray-100'
                }`}>
                  <Package className="w-5 h-5 text-gray-400" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>{p.name}</p>
                <p className="text-xs text-gray-500">
                  {p.quantity > 1 ? `x${p.quantity} · ` : ''}
                  {p.price ? `${(p.price * (p.quantity || 1)).toLocaleString('fr-FR')} ${p.currency}` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-4 pt-3 flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
            isDark ? 'bg-space-700' : 'bg-gray-100'
          }`}>
            <ShoppingCart className="w-5 h-5 text-[#128C7E]" />
          </div>
          <div>
            <p className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              {order.itemCount} article{order.itemCount > 1 ? 's' : ''}
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className={`px-4 py-3 border-t mt-2 ${
        isDark ? 'border-space-600' : 'border-gray-100'
      }`}>
        <div className="flex items-center justify-between">
          <span className={`text-xs font-black uppercase tracking-wider ${
            isDark ? 'text-gray-500' : 'text-gray-400'
          }`}>Total estimé</span>
          <span className="text-sm font-bold text-[#128C7E]">{total}</span>
        </div>
        {order.message && (
          <p className={`text-xs mt-1 italic ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>“{order.message}”</p>
        )}
      </div>
    </div>
  )
}

// Message image: fetch with auth and display (for user-sent images)
function MessageImage({ conversationId, messageId, tempMediaUrl }) {
  const [src, setSrc] = useState(null)
  const [error, setError] = useState(false)
  const blobUrlRef = useRef(null)

  useEffect(() => {
    if (tempMediaUrl && tempMediaUrl.startsWith('blob:')) {
      setSrc(tempMediaUrl)
      return
    }
    if (!conversationId || !messageId || messageId.startsWith('temp-')) return
    setError(false)
    setSrc(null)
    api.get(`/conversations/${conversationId}/messages/${messageId}/media`, { responseType: 'blob' })
      .then((res) => {
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
        const url = URL.createObjectURL(res.data)
        blobUrlRef.current = url
        setSrc(url)
      })
      .catch(() => setError(true))
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current)
        blobUrlRef.current = null
      }
    }
  }, [conversationId, messageId, tempMediaUrl])

  if (error) return <span className="text-xs text-gray-500">[Image non disponible]</span>
  if (!src) return <span className="text-xs text-gray-500">Chargement...</span>
  return (
    <img
      src={src}
      alt="Image"
      className="rounded-lg max-w-full max-h-64 object-contain my-1"
    />
  )
}

// Message video: fetch with auth and display
function MessageVideo({ conversationId, messageId, tempMediaUrl }) {
  const [src, setSrc] = useState(null)
  const [error, setError] = useState(false)
  const blobUrlRef = useRef(null)

  useEffect(() => {
    if (tempMediaUrl && tempMediaUrl.startsWith('blob:')) {
      setSrc(tempMediaUrl)
      return
    }
    if (!conversationId || !messageId || messageId.startsWith('temp-')) return
    setError(false)
    setSrc(null)
    api.get(`/conversations/${conversationId}/messages/${messageId}/media`, { responseType: 'blob' })
      .then((res) => {
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
        const url = URL.createObjectURL(res.data)
        blobUrlRef.current = url
        setSrc(url)
      })
      .catch(() => setError(true))
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current)
        blobUrlRef.current = null
      }
    }
  }, [conversationId, messageId, tempMediaUrl])

  if (error) return <span className="text-xs text-gray-500">[Vidéo non disponible]</span>
  if (!src) return <span className="text-xs text-gray-500">Chargement de la vidéo...</span>
  return (
    <video
      src={src}
      controls
      className="rounded-lg max-w-full max-h-64 object-contain my-1"
    />
  )
}

// Assistant product image: fetch by path (e.g. /api/products/image/xxx.png) with auth
function AssistantMessageImage({ mediaUrl }) {
  const [src, setSrc] = useState(null)
  const [error, setError] = useState(false)
  const blobUrlRef = useRef(null)
  const path = mediaUrl?.replace(/^\/api\/?/, '') // baseURL is /api
  useEffect(() => {
    if (!path) return
    setError(false)
    setSrc(null)
    api.get(path, { responseType: 'blob' })
      .then((res) => {
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
        const url = URL.createObjectURL(res.data)
        blobUrlRef.current = url
        setSrc(url)
      })
      .catch(() => setError(true))
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current)
        blobUrlRef.current = null
      }
    }
  }, [path])
  if (error) return <span className="text-xs text-gray-500">[Image non disponible]</span>
  if (!src) return <span className="text-xs text-gray-500">Chargement...</span>
  return (
    <img
      src={src}
      alt="Photo produit"
      className="rounded-lg max-w-full max-h-64 object-contain my-1"
    />
  )
}

// Premium Audio Player Component
function MessageAudio({ conversationId, messageId, isDark, isAssistant }) {
  const [src, setSrc] = useState(null)
  const [loading, setLoading] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [error, setError] = useState(null)
  const audioRef = useRef(null)

  useEffect(() => {
    if (!conversationId || !messageId) return
    let objectUrl = null;
    setLoading(true)
    api.get(`/conversations/${conversationId}/messages/${messageId}/media`, { responseType: 'blob' })
      .then((res) => {
        // res.data is already a Blob because of responseType: 'blob'
        console.log(`[Audio] Received blob: type=${res.data.type}, size=${res.data.size}`);
        objectUrl = URL.createObjectURL(res.data)
        setSrc(objectUrl)
        setLoading(false)
        setError(null)
      })
      .catch((err) => {
        console.error('Error fetching audio:', err)
        setError(err.response?.status === 404 ? 'Média introuvable' : 'Erreur de chargement')
        setLoading(false)
      })

    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }, [conversationId, messageId])

  const togglePlay = () => {
    if (audioRef.current) {
      if (playing) audioRef.current.pause()
      else audioRef.current.play()
      setPlaying(!playing)
    }
  }

  const togglePlaybackRate = () => {
    const rates = [1, 1.5, 2]
    const nextRate = rates[(rates.indexOf(playbackRate) + 1) % rates.length]
    setPlaybackRate(nextRate)
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate
    }
  }

  const onLoadedMetadata = () => {
    if (audioRef.current) setDuration(audioRef.current.duration)
  }

  const onTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      // Handle the case where duration was Infinity and just became available
      if (duration === 0 || duration === Infinity) {
        setDuration(audioRef.current.duration);
      }
    }
  }

  const onDurationChange = () => {
    if (audioRef.current) {
      const d = audioRef.current.duration;
      if (d && d !== Infinity) setDuration(d);
    }
  }

  const onEnded = () => {
    setPlaying(false)
    setCurrentTime(0)
  }

  const formatTime = (time) => {
    if (isNaN(time) || time === Infinity) return '--:--'
    const mins = Math.floor(time / 60)
    const secs = Math.floor(time % 60)
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`
  }

  if (loading) return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-black/5 animate-pulse min-w-[200px]">
      <div className="w-8 h-8 rounded-full bg-black/10" />
      <div className="flex-1 h-1.5 rounded-full bg-black/10" />
    </div>
  )

  if (error) return (
    <div className="flex flex-col gap-2 p-3 bg-red-500/5 rounded-xl border border-red-500/10">
      <div className="text-xs text-red-500/70 italic flex items-center gap-2">
        <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></div>
        {error}
      </div>
      {src && (
        <a 
          href={src} 
          download={`audio_${messageId}.mp3`}
          className="text-[10px] text-red-500/50 hover:text-red-500 underline flex items-center gap-1"
        >
          <Download className="w-3 h-3" />
          Télécharger pour tester
        </a>
      )}
    </div>
  )

  if (!src) return <span className="text-xs opacity-50 italic">Audio non disponible</span>

  return (
    <div className={`flex items-center gap-3 px-3 py-2 rounded-2xl transition-all duration-300 min-w-[240px] ${
      isAssistant 
        ? isDark ? 'bg-space-950/40' : 'bg-black/5' 
        : 'bg-white/10'
    }`}>
      <audio 
        ref={audioRef} 
        key={src}
        src={src} 
        preload="metadata"
        onLoadedMetadata={onLoadedMetadata} 
        onDurationChange={onDurationChange}
        onTimeUpdate={onTimeUpdate} 
        onEnded={onEnded}
        onError={(e) => {
          console.error('Audio element error:', e);
          setError('Erreur de lecture audio');
        }}
      />
      
      <button 
        onClick={togglePlay}
        className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 flex-shrink-0 ${
          isAssistant
            ? isDark ? 'bg-gold-500 text-space-950' : 'bg-gold-400 text-white'
            : 'bg-white text-emerald-600'
        }`}
      >
        {playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1.5">
        <div className="relative h-7 flex items-center gap-[3px] group/wave">
          {[...Array(24)].map((_, i) => {
            const progress = (currentTime / duration) * 24;
            const isActive = i < progress;
            // More dynamic wave pattern
            const height = 25 + Math.sin(i * 0.7 + (playing ? Date.now() * 0.005 : 0)) * 15 + Math.random() * 5; 
            return (
              <div 
                key={i} 
                className={`w-[3px] rounded-full transition-all duration-300 ${
                  playing && isActive ? 'animate-pulse' : ''
                } ${
                  isActive 
                    ? isAssistant ? 'bg-gold-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]' : 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.5)]'
                    : isAssistant ? 'bg-gold-500/20' : 'bg-white/20'
                }`}
                style={{ 
                  height: `${height}%`,
                  transitionDelay: `${i * 20}ms`
                }}
              />
            )
          })}
          <input 
            type="range"
            min="0"
            max={duration || 0}
            step="0.01"
            value={currentTime}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setCurrentTime(val);
              if (audioRef.current) audioRef.current.currentTime = val;
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
          />
        </div>
        
        <div className="flex justify-between items-center px-0.5">
          <span className={`text-[10px] font-bold ${isAssistant ? 'text-gray-500' : 'text-emerald-100/70'}`}>
            {formatTime(currentTime)}
          </span>
          <div className="flex items-center gap-1">
            <Mic className={`w-3 h-3 ${isAssistant ? 'text-gray-400' : 'text-emerald-100/50'}`} />
            <span className={`text-[10px] font-bold ${isAssistant ? 'text-gray-500' : 'text-emerald-100/70'}`}>
              {formatTime(duration)}
            </span>
          </div>
        </div>
      </div>

      <button 
        onClick={togglePlaybackRate}
        className={`px-2 py-1 rounded-full text-[10px] font-black tracking-tighter transition-all hover:brightness-110 flex-shrink-0 ${
          isAssistant
            ? isDark ? 'bg-space-800 text-gold-400 border border-gold-500/20' : 'bg-white text-gold-500 border border-gold-200 shadow-sm'
            : 'bg-emerald-500/20 text-white border border-white/20'
        }`}
      >
        {playbackRate}x
      </button>

      <a 
        href={src} 
        download={`audio_${messageId}.mp3`}
        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all flex-shrink-0 ${
          isAssistant 
            ? isDark ? 'bg-space-800 text-gold-400 border border-gold-500/20' : 'bg-white text-gold-500 border border-gold-200'
            : 'bg-emerald-500/20 text-white border border-white/20'
        }`}
        title="Télécharger l'audio"
      >
        <Download className="w-3.5 h-3.5" />
      </a>
    </div>
  )
}

// Profile Avatar component with profile picture support
function ProfileAvatar({ agentId, contactJid, name, size = 'md', className = '', profilePictureUrl }) {
  const [imageUrl, setImageUrl] = useState(profilePictureUrl || null)
  const [imageError, setImageError] = useState(false)

  useEffect(() => {
    if (profilePictureUrl) {
      setImageUrl(profilePictureUrl)
      setImageError(false)
    }
  }, [profilePictureUrl])

  useEffect(() => {
    if (agentId && contactJid) {
      const cacheKey = `${agentId}:${contactJid}`

      if (profilePictureUrl) {
        profilePicCache.set(cacheKey, { url: profilePictureUrl, timestamp: Date.now() })
        return
      }

      if (profilePicCache.has(cacheKey)) {
        const cached = profilePicCache.get(cacheKey)
        if (cached.url) setImageUrl(cached.url)
        return
      }

      api.get(`/whatsapp/profile-picture/${agentId}/${encodeURIComponent(contactJid)}`)
        .then(res => {
          profilePicCache.set(cacheKey, { url: res.data.url, timestamp: Date.now() })
          if (res.data.url) setImageUrl(res.data.url)
        })
        .catch(() => profilePicCache.set(cacheKey, { url: null, timestamp: Date.now() }))
    }
  }, [agentId, contactJid, profilePictureUrl])
  
  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
    xl: 'w-14 h-14 text-lg'
  }
  
  const initials = name 
    ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : '?'
  
  const colors = ['bg-blue-500', 'bg-emerald-500', 'bg-blue-500', 'bg-amber-500', 'bg-pink-500', 'bg-cyan-500']
  const colorIndex = name ? name.charCodeAt(0) % colors.length : 0
  const bgColor = colors[colorIndex]
  
  if (imageUrl && !imageError) {
    return (
      <img 
        src={imageUrl} 
        alt={name || 'Contact'}
        className={`${sizeClasses[size]} rounded-full object-cover flex-shrink-0 ${className}`}
        onError={() => setImageError(true)}
      />
    )
  }
  
  return (
    <div className={`${sizeClasses[size]} ${bgColor} rounded-full flex items-center justify-center flex-shrink-0 text-white font-medium ${className}`}>
      {initials}
    </div>
  )
}

// Format phone number for display
const formatPhoneNumber = (number) => {
  if (!number) return ''
  let digits = String(number).replace(/\D/g, '')
  if (!digits) return number

  if (digits.length === 13 && digits.startsWith('255') && /^(0[157]|2[157])/.test(digits.slice(3))) {
    digits = '225' + digits.slice(3)
  } else if (digits.length === 11 && digits.startsWith('255') && /^[0456789]/.test(digits.slice(3))) {
    if (!/^[67]/.test(digits.slice(3))) {
      digits = '225' + digits.slice(3)
    }
  }

  let localPart = ''
  let has225 = false
  if (digits.startsWith('225')) {
    has225 = true
    localPart = digits.slice(3)
  } else {
    localPart = digits
  }

  if (localPart.length === 8) {
    const orangeRegex = /^(0[789]|[456789][789])/
    const mtnRegex = /^(0[456]|[456789][456])/
    const moovRegex = /^(0[123]|[456789][123])/
    const landlineRegex = /^[23]/

    if (orangeRegex.test(localPart)) {
      localPart = '07' + localPart
    } else if (mtnRegex.test(localPart)) {
      localPart = '05' + localPart
    } else if (moovRegex.test(localPart)) {
      localPart = '01' + localPart
    } else if (landlineRegex.test(localPart)) {
      if (/^(22|23|27|30|31|32|33|34|35|36)/.test(localPart)) {
        localPart = '27' + localPart
      } else if (/^(20|24|35)/.test(localPart)) {
        localPart = '25' + localPart
      } else {
        localPart = '21' + localPart
      }
    }
    digits = (has225 ? '225' : '') + localPart
  }

  if (digits.length === 10 && /^(0[157]|2[157])/.test(digits)) {
    digits = '225' + digits
  }

  if (digits.length === 11 && digits.startsWith('33')) {
    return `+${digits.slice(0, 2)} ${digits.slice(2, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`
  } else if (digits.length === 12 && digits.startsWith('224')) {
    return `+${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)} ${digits.slice(11)}`
  } else if (digits.length >= 13 && digits.length <= 15 && digits.startsWith('224')) {
    const rest = digits.slice(3)
    const pairs = rest.match(/.{1,2}/g) || []
    return `+224 ${pairs.join(' ')}`
  } else if (digits.startsWith('225') && digits.length === 13) {
    const local = digits.slice(3)
    return `+225 ${local.slice(0, 2)} ${local.slice(2, 4)} ${local.slice(4, 6)} ${local.slice(6, 8)} ${local.slice(8, 10)}`
  } else if (digits.length >= 10 && digits.length <= 15) {
    const ccLen = digits.length - 10
    const cc = ccLen > 0 ? digits.slice(0, ccLen) : ''
    const rest = digits.slice(ccLen)
    return cc ? `+${cc} ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}` : `+${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`
  }
  return number
}

// Get the best display name for a contact
const getDisplayName = (conv) => {
  // Priority: saved_contact_name (from WhatsApp contacts) > contact_name > push_name > notify_name > verified_biz_name > phone number
  const isJustNumber = (name) => !name || /^\d+$/.test(name.replace(/\D/g, ''))
  
  if (conv.saved_contact_name && !isJustNumber(conv.saved_contact_name)) {
    return conv.saved_contact_name
  }
  if (conv.contact_name && !isJustNumber(conv.contact_name)) {
    return conv.contact_name
  }
  if (conv.push_name) return conv.push_name
  if (conv.notify_name) return conv.notify_name
  if (conv.verified_biz_name) return conv.verified_biz_name
  return conv.contact_number || 'Inconnu'
}

// Check if contact_name is just the phone number
const isNameJustNumber = (name, number) => {
  if (!name || !number) return true
  const cleanName = name.replace(/\D/g, '')
  const cleanNumber = number.replace(/\D/g, '')
  return cleanName === cleanNumber || name === number
}

export default function ConversationDetail() {
  const isLive = useSocketStatus()
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const { showConfirm } = useConfirm()
  const { isDark } = useTheme()
  
  const hasConversionScore = user?.plan_features?.conversion_score

  useEffect(() => {
    refreshUser()
  }, [refreshUser])
  const [conversation, setConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [lastPollTime, setLastPollTime] = useState(null)
  const [editingName, setEditingName] = useState(false)
  const [newContactName, setNewContactName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [humanTakeover, setHumanTakeover] = useState(false)
  const [togglingTakeover, setTogglingTakeover] = useState(false)
  const [messagesHasMore, setMessagesHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedMessageIds, setSelectedMessageIds] = useState(new Set())
  const [deletingMessages, setDeletingMessages] = useState(false)
  const [deletingConversation, setDeletingConversation] = useState(false)
  
  // Voice recording states
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const [isRecordingLoading, setIsRecordingLoading] = useState(false)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const recordingIntervalRef = useRef(null)

  // Media attachment states
  const [selectedMedia, setSelectedMedia] = useState(null)
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState(null)
  const fileInputRef = useRef(null)

  const messagesEndRef = useRef(null)
  const pollIntervalRef = useRef(null)
  const nameInputRef = useRef(null)
  const lastPollTimeRef = useRef(null) // Use ref to avoid stale closure
  const loadConversationRef = useRef(null)
  const socketRefetchTimerRef = useRef(null)
  const lastMarkedReadRef = useRef(null)
  const markReadDebounceRef = useRef(null)

  // Real-time: refetch and incrementally update messages when this conversation is updated
  useConversationSocket((convId, message) => {
    if (convId === id) {
      console.log(`[ConversationDetail] Received socket update for this conversation:`, { message: !!message })
      if (message) {
        setMessages(prev => {
          // Prevent duplicates (already in list or current user sending reply)
          if (prev.some(m => m.id === message.id || (m.whatsapp_id === message.whatsapp_id && message.whatsapp_id))) {
             return prev
          }
          // If there is a pending optimistic message with the same content, replace it with the real message!
          const pendingMatch = prev.find(m => m.sending && m.content === message.content)
          if (pendingMatch) {
             return prev.map(m => m.id === pendingMatch.id ? { ...message, sending: false } : m)
          }
          const merged = [...prev, message]
          merged.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
          return merged
        })
      }
      // Debounced refetch (metadata: takeover/score).
      if (socketRefetchTimerRef.current) clearTimeout(socketRefetchTimerRef.current)
      socketRefetchTimerRef.current = setTimeout(() => {
        const now = Date.now()
        // Throttle to 1.5s to avoid UI flicker on metadata refresh
        if (!lastPollTimeRef.current || now - lastPollTimeRef.current > 1500) {
          lastPollTimeRef.current = now
          loadConversationRef.current?.()
        }
      }, 1200)

      // If user is currently viewing this conversation, auto mark as read (debounced)
      if (markReadDebounceRef.current) clearTimeout(markReadDebounceRef.current)
      markReadDebounceRef.current = setTimeout(() => {
        if (!id) return
        markConversationRead(id)
          .then(() => {
            window.dispatchEvent(new Event('seven-t:refresh-unread-counts'))
            window.dispatchEvent(new CustomEvent('seven-t:conversation-mark-read', { detail: { conversationId: id } }))
          })
          .catch(() => {})
      }, 600)
    }
  })

  useEffect(() => {
    loadConversation()
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current)
      }
      if (socketRefetchTimerRef.current) {
        clearTimeout(socketRefetchTimerRef.current)
        socketRefetchTimerRef.current = null
      }
      if (markReadDebounceRef.current) {
        clearTimeout(markReadDebounceRef.current)
        markReadDebounceRef.current = null
      }
    }
  }, [id])

  useEffect(() => {
    // Only scroll smoothly if messages are few or it's not a flood
    const behavior = messages.length > 50 ? 'auto' : 'smooth'
    const timeout = setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior })
    }, 100)
    return () => clearTimeout(timeout)
  }, [messages])

  // Start polling for new messages
  useEffect(() => {
    if (conversation && !loading) {
      let pollStopped = false
      const tick = async () => {
        if (!lastPollTimeRef.current || pollStopped) return
        try {
          const data = await getNewConversationMessages(id, lastPollTimeRef.current)
          if (data.messages && data.messages.length > 0) {
            setMessages(prev => {
              const existingIds = new Set(prev.map(m => m.id))
              const newMsgs = data.messages.filter(m => !existingIds.has(m.id))
              const merged = [...prev, ...newMsgs]
              merged.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
              return merged
            })
          }
          lastPollTimeRef.current = data.timestamp
          setLastPollTime(data.timestamp)
        } catch (error) {
          const status = error.response?.status
          if (status === 404 || status === 500) {
            pollStopped = true
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current)
              pollIntervalRef.current = null
            }
            if (status === 500) console.error('Polling stopped after server error (500)')
            return
          }
          console.error('Polling error:', error)
        }
      }
      pollIntervalRef.current = setInterval(tick, 10000)
    }
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current)
        pollIntervalRef.current = null
      }
    }
  }, [conversation, loading, id])

  const loadConversation = async () => {
    try {
      const response = await api.get(`/conversations/${id}`)
      setConversation(response.data.conversation)
      setMessages(response.data.messages)
      setMessagesHasMore(response.data.messagesHasMore === true)
      setHumanTakeover(response.data.conversation?.human_takeover === 1)
      const now = new Date().toISOString()
      setLastPollTime(now)
      lastPollTimeRef.current = now // Update ref too

      // Mark as read once per conversation open
      if (id && lastMarkedReadRef.current !== id) {
        lastMarkedReadRef.current = id
        markConversationRead(id)
          .then(() => {
            window.dispatchEvent(new Event('seven-t:refresh-unread-counts'))
            window.dispatchEvent(new CustomEvent('seven-t:conversation-mark-read', { detail: { conversationId: id } }))
          })
          .catch(() => {})
      }
    } catch (error) {
      toast.error('Conversation non trouvée')
      navigate('/dashboard/conversations')
    } finally {
      setLoading(false)
    }
  }
  loadConversationRef.current = loadConversation

  const handleLoadOlderMessages = async () => {
    if (loadingMore || !messages.length || !messagesHasMore) return
    const oldestCreatedAt = messages[0].created_at
    setLoadingMore(true)
    try {
      const data = await getMessagesWithPagination(id, { before: oldestCreatedAt, limit: 50 })
      if (data.messages && data.messages.length > 0) {
        setMessages(prev => [...data.messages, ...prev])
      }
      if (data.hasMore === false) setMessagesHasMore(false)
    } catch (error) {
      toast.error('Impossible de charger les messages précédents')
    } finally {
      setLoadingMore(false)
    }
  }

  const toggleHumanTakeover = async () => {
    setTogglingTakeover(true)
    try {
      const newValue = !humanTakeover
      await api.post(`/conversations/${id}/human-takeover`, { enabled: newValue })
      setHumanTakeover(newValue)
      setConversation(prev => ({ ...prev, human_takeover: newValue ? 1 : 0 }))
      toast.success(newValue 
        ? 'Mode humain activé - L\'IA ne répondra plus automatiquement' 
        : 'Mode IA activé - L\'IA répondra automatiquement'
      )
    } catch (error) {
      toast.error('Erreur lors du changement de mode')
    } finally {
      setTogglingTakeover(false)
    }
  }

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 50 * 1024 * 1024) {
      toast.error('Le fichier ne doit pas dépasser 50 Mo')
      return
    }
    setSelectedMedia(file)
    setMediaPreviewUrl(URL.createObjectURL(file))
  }

  const cancelSelectedMedia = () => {
    setSelectedMedia(null)
    if (mediaPreviewUrl) {
      URL.revokeObjectURL(mediaPreviewUrl)
      setMediaPreviewUrl(null)
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSendMedia = async (file, captionText) => {
    if (!conversation) return
    setSending(true)
    const formData = new FormData()
    formData.append('media', file)
    if (captionText) formData.append('caption', captionText)

    const isVideo = file.type.includes('video')
    const messageType = isVideo ? 'video' : 'image'

    // Optimistic update
    const tempId = `temp-${Date.now()}`
    const tempMessage = {
      id: tempId,
      role: 'assistant',
      content: captionText || (isVideo ? '[Vidéo]' : '[Image]'),
      message_type: messageType,
      media_url: mediaPreviewUrl, // temporary local blob URL
      created_at: new Date().toISOString(),
      sending: true,
      sender_type: 'human'
    }
    setMessages(prev => [...prev, tempMessage])
    setInput('')
    cancelSelectedMedia()

    try {
      const result = await api.post(`/conversations/${id}/send-media`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      
      setMessages(prev => {
        const realId = result.data?.messageId || tempId
        if (prev.some(m => m.id === realId && m.id !== tempId)) {
          return prev.filter(m => m.id !== tempId)
        }
        return prev.map(m => 
          m.id === tempId 
            ? { ...m, id: realId, media_url: result.data?.media_url || m.media_url, sending: false, sender_type: 'human' }
            : m
        )
      })
      toast.success('Média envoyé')
    } catch (error) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(error.response?.data?.error || "Erreur lors de l'envoi du média")
    } finally {
      setSending(false)
    }
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if ((!input.trim() && !selectedMedia) || sending || !conversation) return

    if (selectedMedia) {
      await handleSendMedia(selectedMedia, input.trim())
      return
    }

    const messageText = input.trim()
    setInput('')
    setSending(true)

    // Optimistic update
    const tempId = `temp-${Date.now()}`
    const tempMessage = {
      id: tempId,
      role: 'assistant',
      content: messageText,
      created_at: new Date().toISOString(),
      sending: true,
      sender_type: 'human'
    }
    setMessages(prev => [...prev, tempMessage])

    try {
      const result = await sendToConversation(conversation.agent_id, id, messageText)
      
      // Replace temp message with real one
      setMessages(prev => {
        const realId = result.messageId
        if (prev.some(m => m.id === realId && m.id !== tempId)) {
          return prev.filter(m => m.id !== tempId)
        }
        return prev.map(m => 
          m.id === tempId 
            ? { ...m, id: realId, sending: false, sender_type: 'human' }
            : m
        )
      })
      
      toast.success('Message envoyé')
    } catch (error) {
      // Remove temp message on error
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(error.response?.data?.error || "Erreur lors de l'envoi")
    } finally {
      setSending(false)
    }
  }

  // Voice Recording Logic
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      audioChunksRef.current = []

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/ogg; codecs=opus' })
        if (audioBlob.size > 1000) { // Only send if not too small (avoids accidental clicks)
          await handleSendVoice(audioBlob)
        }
        stream.getTracks().forEach(track => track.stop())
      }

      recorder.start()
      setIsRecording(true)
      setRecordingTime(0)
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1)
      }, 1000)
    } catch (err) {
      console.error('Recording error:', err)
      toast.error('Impossible d\'accéder au microphone')
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      clearInterval(recordingIntervalRef.current)
      setIsRecording(false)
    }
  }

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      audioChunksRef.current = [] // Clear chunks so onstop doesn't send
      mediaRecorderRef.current.stop()
      clearInterval(recordingIntervalRef.current)
      setIsRecording(false)
      toast.error('Enregistrement annulé')
    }
  }

  const handleSendVoice = async (blob) => {
    if (!conversation) return
    setIsRecordingLoading(true)
    const formData = new FormData()
    formData.append('audio', blob, 'recording.ogg')

    try {
      const result = await api.post(`/whatsapp/send-audio/${conversation.agent_id}/${id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      toast.success('Message vocal envoyé')
      // Incremental update will happen via socket or polling
    } catch (error) {
      toast.error('Erreur lors de l\'envoi du vocal')
    } finally {
      setIsRecordingLoading(false)
    }
  }

  const handleSync = async () => {
    if (syncing || !conversation) return
    setSyncing(true)

    try {
      const result = await syncMessages(conversation.agent_id, id, 100)
      toast.success(result.message || 'Synchronisation terminée')
      // Reload conversation to get new messages
      await loadConversation()
    } catch (error) {
      toast.error(error.response?.data?.error || 'Erreur lors de la synchronisation')
    } finally {
      setSyncing(false)
    }
  }

  const toggleMessageSelection = (messageId) => {
    setSelectedMessageIds(prev => {
      const next = new Set(prev)
      if (next.has(messageId)) next.delete(messageId)
      else next.add(messageId)
      return next
    })
  }

  const selectAllMessages = () => {
    setSelectedMessageIds(new Set(messages.map(m => m.id)))
  }

  const handleDeleteSelection = async () => {
    if (selectedMessageIds.size === 0 || deletingMessages) return
    const ok = await showConfirm({
      title: 'Supprimer les messages sélectionnés',
      message: `Êtes-vous sûr de vouloir supprimer ${selectedMessageIds.size} message(s) ? Cette action est irréversible.`,
      variant: 'danger',
      confirmLabel: 'Supprimer'
    })
    if (!ok) return
    setDeletingMessages(true)
    try {
      const result = await deleteMessages(id, { message_ids: Array.from(selectedMessageIds) })
      toast.success(result.message || 'Messages supprimés')
      setSelectionMode(false)
      setSelectedMessageIds(new Set())
      await loadConversation()
    } catch (error) {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    } finally {
      setDeletingMessages(false)
    }
  }

  const handleDeleteAllMessages = async () => {
    if (messages.length === 0 || deletingMessages) return
    const ok = await showConfirm({
      title: 'Supprimer tous les messages',
      message: 'Supprimer tous les messages de cette conversation ? Cette action est irréversible.',
      variant: 'danger',
      confirmLabel: 'Tout supprimer'
    })
    if (!ok) return
    setDeletingMessages(true)
    try {
      const result = await deleteMessages(id, { delete_all: true })
      toast.success(result.message || 'Messages supprimés')
      setSelectionMode(false)
      setSelectedMessageIds(new Set())
      await loadConversation()
    } catch (error) {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    } finally {
      setDeletingMessages(false)
    }
  }

  const handleDeleteConversation = async () => {
    if (deletingConversation) return
    const ok = await showConfirm({
      title: 'Supprimer la conversation',
      message: 'Supprimer toute la conversation et tous les messages ? Cette action est irréversible.',
      variant: 'danger',
      confirmLabel: 'Supprimer'
    })
    if (!ok) return
    setDeletingConversation(true)
    try {
      await api.delete(`/conversations/${id}`)
      toast.success('Conversation supprimée')
      navigate('/dashboard/conversations')
    } catch (error) {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    } finally {
      setDeletingConversation(false)
    }
  }

  const handleExportPdf = async () => {
    if (exportingPdf) return
    setExportingPdf(true)
    try {
      const response = await api.get(`/conversations/${id}/export/pdf`, { responseType: 'blob' })
      const blob = new Blob([response.data], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const safeName = (conversation?.contact_name || conversation?.contact_number || 'conversation')
        .toString()
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^\w\-]/g, '')
      const link = document.createElement('a')
      link.href = url
      link.download = `conversation-${safeName || id}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error('Erreur lors de l’export PDF')
    } finally {
      setExportingPdf(false)
    }
  }

  const startEditingName = () => {
    const currentName = isNameJustNumber(conversation.contact_name, conversation.contact_number)
      ? ''
      : conversation.contact_name
    setNewContactName(currentName)
    setEditingName(true)
    setTimeout(() => nameInputRef.current?.focus(), 100)
  }

  const cancelEditingName = () => {
    setEditingName(false)
    setNewContactName('')
  }

  const saveContactName = async () => {
    if (!newContactName.trim()) {
      toast.error('Veuillez entrer un nom')
      return
    }
    
    setSavingName(true)
    try {
      await api.put(`/conversations/${id}/contact`, { contact_name: newContactName.trim() })
      setConversation(prev => ({ ...prev, contact_name: newContactName.trim() }))
      toast.success('Nom du contact mis à jour')
      setEditingName(false)
    } catch (error) {
      toast.error('Erreur lors de la mise à jour')
    } finally {
      setSavingName(false)
    }
  }

  const formatTime = (dateString) => {
    return new Date(dateString).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    })
  }

  // Group messages by date
  const groupedMessages = messages.reduce((groups, message) => {
    const date = new Date(message.created_at).toDateString()
    if (!groups[date]) {
      groups[date] = []
    }
    groups[date].push(message)
    return groups
  }, {})

  const displayName = conversation ? getDisplayName(conversation) : 'Conversation'
  usePageTitle(`${displayName} – Conversations`)

  if (loading) {
    return (
      <div className="w-full flex items-center justify-center min-h-64 py-8">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gold-400 flex-shrink-0" aria-hidden />
      </div>
    )
  }

  const chatPattern = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgdmlld0JveD0iMCAwIDQwIDQwIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiM2NDc0OGIiIGZpbGwtb3BhY2l0eT0iMC4wNCI+PHBhdGggZD0iTTAgMDBoMTh2MThIMHoiLz48cGF0aCBkPSJNMjAgMjBoMTh2MThIMjB6Ii8+PC9nPjwvZz48L3N2Zz4="

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 min-w-0 pb-10">
      <Breadcrumbs items={[
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Conversations', href: '/dashboard/conversations' },
        { label: displayName }
      ]} />
      {/* Header - Sticky & Premium */}
      <div className={`sticky top-0 z-30 mb-4 sm:mb-6 rounded-2xl border transition-all duration-300 ${
        isDark ? 'bg-space-900/90 border-space-700/50' : 'bg-white/95 border-gray-200 shadow-sm'
      } backdrop-blur-xl`}>
        <div className="p-3 sm:p-4">
          <div className="flex flex-col gap-4">
            {/* Top Bar: Back & Actions */}
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => navigate('/dashboard/conversations')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl transition-all ${
                  isDark ? 'text-gray-400 hover:text-white hover:bg-space-800' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                }`}
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium">Retour</span>
              </button>
              
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => loadConversation()}
                  className={`p-2 rounded-xl transition-all ${isDark ? 'hover:bg-space-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}
                  title="Rafraîchir"
                >
                  <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
                </button>
                {isLive && (
                  <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 text-xs font-bold uppercase tracking-wider border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                )}
                <button
                  onClick={handleSync}
                  disabled={syncing}
                  className={`p-2 rounded-xl transition-all ${isDark ? 'hover:bg-space-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}
                  title="Synchroniser"
                >
                  <RefreshCw className={`w-5 h-5 ${syncing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={handleExportPdf}
                  disabled={exportingPdf}
                  className={`p-2 rounded-xl transition-all ${isDark ? 'hover:bg-space-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}
                  title="Exporter PDF"
                >
                  <FileDown className={`w-5 h-5 ${exportingPdf ? 'animate-pulse' : ''}`} />
                </button>
                <div className={`w-px h-6 mx-1 ${isDark ? 'bg-space-700' : 'bg-gray-200'}`} />
                <button
                  onClick={handleDeleteConversation}
                  disabled={deletingConversation}
                  className={`p-2 rounded-xl transition-all text-red-400 hover:bg-red-500/10`}
                  title="Supprimer la conversation"
                >
                  {deletingConversation ? <Loader2 className="w-5 h-5 animate-spin" /> : <Trash2 className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Profile Bar */}
            <div className="flex items-center gap-3 sm:gap-4">
              <ProfileAvatar 
                agentId={conversation.agent_id}
                contactJid={conversation.contact_jid}
                name={getDisplayName(conversation)}
                profilePictureUrl={conversation.profile_picture}
                size="lg"
                className="ring-4 ring-gold-400/10"
              />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-display font-bold text-gray-100 truncate">
                    {editingName ? (
                      <div className="flex items-center gap-2">
                        <input
                          autoFocus
                          type="text"
                          value={newContactName}
                          onChange={(e) => setNewContactName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveContactName()
                            if (e.key === 'Escape') setEditingName(false)
                          }}
                          className="bg-transparent border-b border-gold-400 focus:outline-none w-40 sm:w-64"
                        />
                        <button onClick={saveContactName} className="text-emerald-400 p-1"><Check className="w-4 h-4" /></button>
                        <button onClick={() => setEditingName(false)} className="text-red-400 p-1"><X className="w-4 h-4" /></button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 truncate">
                        <span className={isDark ? 'text-white' : 'text-gray-900'}>
                          {isNameJustNumber(conversation.contact_name, conversation.contact_number)
                            ? formatPhoneNumber(conversation.contact_number)
                            : conversation.contact_name
                          }
                        </span>
                        <button onClick={() => { setNewContactName(conversation.contact_name || ''); setEditingName(true); }} className="text-gray-500 hover:text-gold-400">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-gray-500">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {formatPhoneNumber(conversation.contact_number)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Bot className="w-3.5 h-3.5" />
                    {conversation.agent_name}
                  </span>
                  {hasConversionScore && conversation.conversion_score != null && (
                    <span className="flex items-center gap-1 px-1.5 rounded-full bg-gold-400/10 text-gold-400 font-medium border border-gold-400/20">
                      Score: {conversation.conversion_score}
                    </span>
                  )}
                </div>
              </div>

              {/* IA/Humain Toggle Badge */}
              <button
                onClick={toggleHumanTakeover}
                disabled={togglingTakeover}
                className={`group relative flex items-center gap-2 px-3 sm:px-4 py-2 rounded-2xl font-bold text-xs uppercase tracking-wider transition-all duration-300 overflow-hidden ${
                  humanTakeover
                    ? 'bg-blue-500 text-white shadow-[0_0_15px_rgba(59,130,246,0.5)]'
                    : 'bg-emerald-500 text-white shadow-[0_0_15px_rgba(52,211,153,0.5)]'
                }`}
              >
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                {humanTakeover ? <User className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{humanTakeover ? 'Humain' : 'IA'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

        {/* Messages Container with Pattern Overlay */}
        <div className={`relative min-h-[400px] h-[60vh] sm:h-[600px] max-h-[80vh] flex flex-col overflow-hidden rounded-2xl border ${
          isDark ? 'bg-space-950 border-space-700/50' : 'bg-gray-50 border-gray-200'
        }`}>
          <div 
            className="absolute inset-0 opacity-[0.03] pointer-events-none" 
            style={{ backgroundImage: `url("${chatPattern}")` }} 
          />
          
          <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4">
          {selectionMode && messages.length > 0 && (
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-space-600">
              <button
                type="button"
                onClick={selectAllMessages}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-space-700 text-gray-300 hover:text-gold-400 text-sm"
              >
                <CheckSquare className="w-4 h-4" />
                Tout sélectionner
              </button>
              <span className="text-sm text-gray-500">
                {selectedMessageIds.size} message(s) sélectionné(s)
              </span>
            </div>
          )}
          {messagesHasMore && messages.length > 0 && (
            <div className="flex justify-center mb-4">
              <button
                type="button"
                onClick={handleLoadOlderMessages}
                disabled={loadingMore}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-space-700 text-gray-400 hover:text-gold-400 hover:bg-space-600 transition-colors disabled:opacity-50 text-sm"
              >
                {loadingMore ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Charger les messages précédents
              </button>
            </div>
          )}
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              <Bot className="w-12 h-12 mb-2 opacity-50" />
              <p>Aucun message dans cette conversation</p>
              <button
                onClick={handleSync}
                disabled={syncing}
                className="mt-4 text-gold-400 hover:text-gold-300 text-sm"
              >
                Synchroniser l'historique
              </button>
            </div>
          ) : (
            Object.entries(groupedMessages).map(([date, msgs]) => (
              <div key={date}>
                <div className="flex justify-center mb-4">
                  <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${isDark ? 'bg-space-800 text-gray-500' : 'bg-gray-200 text-gray-500'}`}>
                    {formatDate(date)}
                  </span>
                </div>
                {msgs.map((message) => {
                  const isHumanSender = message.sender_type === 'human' || message.message_type === 'manual'
                  const isSelected = selectedMessageIds.has(message.id)
                  return (
                    <div
                      key={message.id}
                      className={`flex items-end gap-2 mb-2 animate-fadeIn ${message.role === 'user' ? 'justify-start' : 'justify-end'}`}
                    >
                      {message.role === 'user' && (
                        <ProfileAvatar 
                          agentId={null} 
                          contactJid={null} 
                          name={displayName} 
                          size="sm" 
                          className="mb-1 hidden sm:flex"
                        />
                      )}

                      <div className={`group relative max-w-[85%] sm:max-w-[70%] px-4 py-2.5 shadow-sm transition-all duration-200 ${
                        message.role === 'user'
                          ? `rounded-2xl rounded-bl-none ${isDark ? 'bg-space-800 text-gray-100' : 'bg-white text-gray-800 shadow-md border border-gray-100'}`
                          : isHumanSender
                          ? `rounded-2xl rounded-br-none ${isDark ? 'bg-emerald-600 text-white shadow-[0_4px_12px_rgba(5,150,105,0.2)]' : 'bg-emerald-50 text-emerald-900 border border-emerald-100 shadow-sm'}`
                          : `rounded-2xl rounded-br-none ${isDark ? 'bg-gold-500 text-space-950 font-medium shadow-[0_4px_12px_rgba(210,153,34,0.2)]' : 'bg-[#FFF9E5] text-amber-900 border border-amber-200/50 font-medium shadow-sm'}`
                      } ${message.sending ? 'opacity-70 scale-[0.98]' : 'hover:scale-[1.01]'}`}>
                        
                        {/* Indicator for selection in bubble */}
                        {selectionMode && (
                          <div 
                            onClick={(e) => { e.stopPropagation(); toggleMessageSelection(message.id); }}
                            className="absolute -left-10 top-1/2 -translate-y-1/2 p-2 cursor-pointer text-gray-500 hover:text-gold-400"
                          >
                            {isSelected ? <CheckSquare className="w-5 h-5 text-gold-400" /> : <Square className="w-5 h-5" />}
                          </div>
                        )}

                        {/* Sender Label for Bot/Human */}
                        {message.role === 'assistant' && (
                          <div className={`flex items-center gap-1 mb-1 text-[10px] uppercase tracking-widest font-bold opacity-80 ${
                            isHumanSender 
                              ? isDark ? 'text-emerald-100' : 'text-emerald-700'
                              : isDark ? 'text-space-900/60' : 'text-amber-800/80'
                          }`}>
                            {isHumanSender ? (
                              <><UserCheck className="w-3 h-3" /> Humain</>
                            ) : (
                              <><Sparkles className="w-3 h-3" /> Assistant IA</>
                            )}
                          </div>
                        )}

                        {(message.media_url || message.message_type === 'audio' || message.message_type === 'image' || message.message_type === 'video' || message.content === '[Audio]' || message.content === '[Image]' || message.content === '[Vidéo]') && message.role === 'user' ? (
                          <div className="mb-2">
                            {(message.message_type === 'audio' || message.content === '[Audio]') ? (
                              <MessageAudio 
                                conversationId={id} 
                                messageId={message.id} 
                                isDark={isDark} 
                                isAssistant={message.role === 'assistant'} 
                              />
                            ) : message.message_type === 'image' || message.content === '[Image]' ? (
                              <MessageImage conversationId={id} messageId={message.id} tempMediaUrl={message.media_url?.startsWith('blob:') ? message.media_url : null} />
                            ) : message.message_type === 'video' || message.content === '[Vidéo]' ? (
                              <MessageVideo conversationId={id} messageId={message.id} tempMediaUrl={message.media_url?.startsWith('blob:') ? message.media_url : null} />
                            ) : null}
                          </div>
                        ) : (message.role === 'assistant' && (message.media_url || message.message_type === 'audio' || message.message_type === 'image' || message.message_type === 'video' || message.content?.includes('/api/products/image/') || message.content === '[Audio]' || message.content === '[Image]' || message.content === '[Vidéo]')) ? (
                          <div className="mb-2">
                            {(message.message_type === 'audio' || message.content === '[Audio]') ? (
                              <MessageAudio 
                                conversationId={id} 
                                messageId={message.id} 
                                isDark={isDark} 
                                isAssistant={true} 
                              />
                            ) : message.message_type === 'image' || message.content === '[Image]' ? (
                              message.media_url ? (
                                <MessageImage conversationId={id} messageId={message.id} tempMediaUrl={message.media_url?.startsWith('blob:') ? message.media_url : null} />
                              ) : (
                                <AssistantMessageImage mediaUrl={message.content?.match(/\/api\/products\/image\/[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp|gif)/)?.[0]} />
                              )
                            ) : message.message_type === 'video' || message.content === '[Vidéo]' ? (
                              <MessageVideo conversationId={id} messageId={message.id} tempMediaUrl={message.media_url?.startsWith('blob:') ? message.media_url : null} />
                            ) : (message.content?.includes('/api/products/image/')) ? (
                              <AssistantMessageImage mediaUrl={message.content?.match(/\/api\/products\/image\/[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp|gif)/)?.[0]} />
                            ) : null}
                          </div>
                        ) : null}

                        {message.is_status_reply === 1 && (
                          <div className={`flex items-center gap-1.5 mb-2 px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider ${
                            isDark ? 'bg-blue-500/10 border border-blue-500/20 text-blue-400' : 'bg-blue-50 border border-blue-100 text-blue-600'
                          }`}>
                            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                            Réponse au statut
                          </div>
                        )}

                        {message.quoted_content && (
                          <div className={`mb-2 p-2 rounded-lg border-l-4 text-xs italic ${
                            isDark ? 'bg-space-700/50 border-gold-600/50 text-gray-400' : 'bg-gray-100 border-gold-400 text-gray-600'
                          }`}>
                            {message.quoted_content}
                          </div>
                        )}

                        {/* WhatsApp Business Order Card */}
                        {message.message_type === 'order' ? (
                          <OrderMessageCard content={message.content} isDark={isDark} />
                        ) : message.message_type === 'poll' || message.content?.startsWith('[Sondage]') ? (
                          <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${
                            isDark ? 'bg-blue-500/10 border-blue-500/20' : 'bg-blue-50 border-blue-100'
                          }`}>
                            <span className="text-lg">📊</span>
                            <div>
                              <p className={`text-sm font-semibold ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>Sondage envoyé</p>
                              <p className={`text-xs ${isDark ? 'text-blue-400/70' : 'text-blue-500/80'}`}>{message.content?.replace('📊 ', '').replace('[Sondage] ', '') || 'Sondage'}</p>
                            </div>
                          </div>
                        ) : (message.content && message.content !== '[Image]' && message.content !== '[Audio]' && message.message_type !== 'audio' && message.message_type !== 'image') && (!message.media_url || message.message_type === 'text') ? (
                          <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{message.content}</p>
                        ) : null}

                        <div className={`flex items-center justify-end gap-1.5 mt-1.5 text-[10px] ${
                          message.role === 'user' 
                            ? 'text-gray-500' 
                            : isHumanSender 
                            ? isDark ? 'text-emerald-100/70' : 'text-emerald-600/60'
                            : isDark ? 'text-space-900/40' : 'text-amber-800/40'
                        }`}>
                          <span>{formatTime(message.created_at)}</span>
                          {message.role === 'assistant' && !message.sending && <Check className="w-3 h-3" />}
                        </div>
                      </div>

                      {message.role === 'assistant' && (
                        <div className="w-8 h-8 rounded-full bg-gold-400/20 flex items-center justify-center mb-1 hidden sm:flex">
                          {isHumanSender ? <User className="w-4 h-4 text-emerald-400" /> : <Bot className="w-4 h-4 text-gold-400" />}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Input - Unified Style */}
        <div className={`p-4 border-t ${isDark ? 'bg-space-900 border-space-700/50' : 'bg-white border-gray-100'}`}>
          {selectedMedia && (
            <div className={`max-w-4xl mx-auto mb-3 p-3 rounded-2xl flex items-center gap-4 border ${
              isDark ? 'bg-space-800 border-space-700' : 'bg-gray-50 border-gray-200'
            }`}>
              {selectedMedia.type.includes('video') ? (
                <video src={mediaPreviewUrl} className="w-16 h-16 object-cover rounded-xl bg-black" />
              ) : (
                <img src={mediaPreviewUrl} alt="Preview" className="w-16 h-16 object-cover rounded-xl" />
              )}
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>{selectedMedia.name}</p>
                <p className="text-xs text-gray-500">{(selectedMedia.size / (1024 * 1024)).toFixed(2)} Mo</p>
              </div>
              <button
                type="button"
                onClick={cancelSelectedMedia}
                className={`p-2 rounded-xl transition-all hover:scale-110 active:scale-95 ${
                  isDark ? 'text-gray-400 hover:text-red-400 hover:bg-space-700' : 'text-gray-500 hover:text-red-500 hover:bg-gray-200'
                }`}
                title="Annuler le média"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSendMessage} className="max-w-4xl mx-auto flex items-end gap-3">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileSelect} 
              accept="image/*,video/*" 
              className="hidden" 
            />
            <div className="flex-1 relative flex items-center gap-2">
              {!isRecording ? (
                <>
                  <div className="flex-1 relative">
                    <textarea
                      rows="1"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          handleSendMessage(e)
                        }
                      }}
                      placeholder={selectedMedia ? "Ajouter une légende..." : "Écrire un message..."}
                      className={`w-full py-3 px-4 pr-20 rounded-2xl border resize-none transition-all focus:ring-2 focus:ring-gold-500/20 max-h-32 scrollbar-hide ${
                        isDark 
                          ? 'bg-space-800 border-space-700 text-white placeholder-gray-500' 
                          : 'bg-gray-50 border-gray-200 text-gray-900 placeholder-gray-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`absolute right-10 bottom-2 p-2 rounded-xl transition-all hover:scale-110 active:scale-95 ${
                        isDark ? 'text-gray-400 hover:text-gold-400' : 'text-gray-400 hover:text-gold-500'
                      }`}
                      title="Joindre une image ou une vidéo"
                    >
                      <Paperclip className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={startRecording}
                      className={`absolute right-2 bottom-2 p-2 rounded-xl transition-all hover:scale-110 active:scale-95 ${
                        isDark ? 'text-gray-400 hover:text-gold-400' : 'text-gray-400 hover:text-gold-500'
                      }`}
                      title="Enregistrer un message vocal"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <button
                    type="submit"
                    disabled={(!input.trim() && !selectedMedia) || sending}
                    className={`p-3.5 rounded-2xl flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg ${
                      isDark
                        ? 'bg-gold-500 text-space-950 hover:bg-gold-400 shadow-gold-500/10'
                        : 'bg-gold-500 text-white hover:bg-gold-600 shadow-gold-500/20'
                    }`}
                  >
                    {sending ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Send className="w-5 h-5" />
                    )}
                  </button>
                </>
              ) : (
                <div className={`flex-1 flex items-center justify-between gap-4 py-2 px-4 rounded-2xl animate-in slide-in-from-bottom-2 duration-300 ${
                  isDark ? 'bg-space-800' : 'bg-gray-50'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
                      <div className="absolute inset-0 w-3 h-3 rounded-full bg-red-500 animate-ping opacity-75" />
                    </div>
                    <span className={`font-mono text-sm font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      {Math.floor(recordingTime / 60)}:{String(recordingTime % 60).padStart(2, '0')}
                    </span>
                  </div>

                  <div className={`flex-1 mx-4 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-space-700' : 'bg-gray-200'}`}>
                    <div className="h-full bg-red-500 animate-pulse" style={{ width: '100%' }} />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={cancelRecording}
                      className="p-2 rounded-xl text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-all"
                      title="Annuler"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className={`p-3 rounded-full flex items-center justify-center shadow-lg transition-all animate-bounce ${
                        isDark ? 'bg-emerald-500 text-white' : 'bg-emerald-500 text-white'
                      }`}
                      title="Envoyer le vocal"
                    >
                      {isRecordingLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>
          <p className="text-[10px] text-center mt-2 text-gray-500 opacity-70">
            L'envoi d'un message manuel active automatiquement le mode intervention humaine.
          </p>
        </div>
      </div>
    </div>
  )
}
