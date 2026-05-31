import makeWASocket, {
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    downloadMediaMessage,
    getAggregateVotesInPollMessage,
    decryptPollVote,
    jidNormalizedUser
} from '@whiskeysockets/baileys';
import { createRedisClient } from '../utils/redisClient.js';
import { useBaileyRedisState, clearBaileySession } from '../utils/baileyRedisState.js';
import { v4 as uuidv4 } from 'uuid';
import { normalizeJid, normalizeIvorianPhone, resolveConversationJid, resolveJidForSend } from '../utils/whatsappUtils.js';
import QRCode from 'qrcode';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'fs';
import db from '../database/init.js';
import { aiService } from './ai.js';
import { hasEnoughCredits, deductCredits } from './credits.js';
import { leadAnalyzer } from './leadAnalyzer.js';
import { orderDetector } from './orderDetector.js';
import { humanInterventionService } from './humanIntervention.js';
import notificationService from './notifications.js';
import { adminAnomaliesService } from './adminAnomalies.js';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);
import { messageAnalyzer } from './messageAnalyzer.js';
import axios from 'axios';

async function downloadMedia(message, type, options = {}) {
    if (message.isOfficial) {
        const mediaId = message.message?.imageMessage?.url 
            || message.message?.videoMessage?.url 
            || message.message?.audioMessage?.url 
            || message.message?.documentMessage?.url;
        if (!mediaId) throw new Error('No media ID found in official message');
        return await whatsappManager.downloadOfficialMedia(mediaId, message.accessToken);
    }
    return await downloadMediaMessage(message, type, options);
}
import supportAnalyzer from './supportAnalyzer.js';
import faqAnalyzer from './faqAnalyzer.js';
import appointmentAnalyzer from './appointmentAnalyzer.js';
import { workflowExecutor } from './workflowExecutor.js';
import { decisionEngine } from './decisionEngine.js';
import { messageAiLogService } from './messageAiLog.js';
import { autoQaService } from './autoQa.js';
import { staticResponses, shortMessagePatterns, pickResponse } from '../config/staticResponses.js';
import { hasFeature, hasModule, hasModuleForUser } from '../config/plans.js';
import { updateConversionScore } from './conversionScore.js';
import { debugIngest } from '../utils/debugIngest.js';
import { retrieveRelevantChunks } from './knowledgeRetrieval.js';
import * as ttsService from './tts.js';
import { conversationMessageQueue } from './conversationMessageQueue.js';
import { notifyConversationUpdate, notifyWhatsAppStatus, notifyWhatsAppQR } from './socketEmitter.js';
import googleCalendarService from './googleCalendar.js';
import { enqueueWorkflow } from '../queues/workflowQueue.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const productImagesDir = join(__dirname, '..', '..', 'uploads', 'products');

/** Load product image buffer from disk (no HTTP fetch to localhost). Returns null if not found or invalid. */
function loadProductImageBuffer(url) {
    try {
        const match = /\/api\/products\/image\/([^/?\s)]+)/.exec(url);
        if (!match) return null;
        const filename = match[1].replace(/\.\./g, '').replace(/[.,;:!?)]+$/, '');
        if (!filename) return null;
        const filepath = join(productImagesDir, filename);
        if (!existsSync(filepath)) return null;
        const buf = readFileSync(filepath);
        if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return null;
        return buf;
    } catch {
        return null;
    }
}

/**
 * Resolves spintax patterns like {Bonjour|Salut|Hello} and applies
 * subtle micro-randomization to spaces and punctuation to defeat
 * message fingerprinting algorithms of WhatsApp/Meta.
 */
function applyAntiBanRandomization(text) {
    if (!text || typeof text !== 'string') return text;

    let result = text;

    // 1. Process Spintax {Option A|Option B|Option C}
    const spintaxPattern = /\{([^{}]+)\}/g;
    let matches;
    while ((matches = spintaxPattern.exec(result)) !== null) {
        const choices = matches[1].split('|');
        const randomChoice = choices[Math.floor(Math.random() * choices.length)];
        result = result.replace(matches[0], () => randomChoice);
        // Reset index to re-evaluate on the updated string
        spintaxPattern.lastIndex = 0;
    }

    // 2. Micro-randomization of spaces (replace standard spaces with non-breaking spaces randomly, e.g. 10% chance)
    const words = result.split(' ');
    if (words.length > 3) {
        result = words.map((word, idx) => {
            if (idx === words.length - 1) return word;
            // 10% chance of using a non-breaking space (\u00A0) instead of standard space
            return Math.random() < 0.10 ? word + '\u00A0' : word + ' ';
        }).join('');
    }

    // 3. Subtle micro-randomization of ending punctuation / emojis
    // We only apply this to normal texts, avoiding links or numbers at the end
    const lastChar = result.slice(-1);
    const endingCharChoices = ['.', '!', '', ' '];
    const endingEmojiChoices = [' 😊', ' 🙏', ' 👍', ' ✨', ''];
    
    // Check if the text does not end with a URL or number or typical media tag
    const isSafeForEndingRandomization = !/(https?:\/\/[^\s]+)$/.test(result) && !/[0-9]$/.test(result);
    
    if (isSafeForEndingRandomization) {
        // Randomly modify or append punctuation if it ends with typical sentence punctuation
        if (['.', '!', '?'].includes(lastChar)) {
            // 30% chance to slightly tweak the ending punctuation
            if (Math.random() < 0.3) {
                const randomPunc = endingCharChoices[Math.floor(Math.random() * endingCharChoices.length)];
                result = result.slice(0, -1) + randomPunc;
            }
        }
        
        // 15% chance to append a small, positive emoji at the end
        if (Math.random() < 0.15) {
            const randomEmoji = endingEmojiChoices[Math.floor(Math.random() * endingEmojiChoices.length)];
            result += randomEmoji;
        }
    }

    return result.trim();
}

// Silent logger for Baileys
const silentLogger = {
    level: 'silent',
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    fatal: () => {},
    child: () => silentLogger
};

// Improved SimpleStore for chats and contacts
class SimpleStore {
    constructor() {
        this.chats = new Map();
        this.contacts = {};
        this.messages = {};
        this.isSyncingHistory = false;
        this.historySyncProgress = 0;
    }

    bind(ev) {
        ev.on('messaging-history.set', ({ chats, contacts, messages, isLatest }) => {
            console.log(`[WhatsApp] Received messaging-history.set: ${chats.length} chats, ${contacts.length} contacts, ${messages.length} messages, isLatest: ${isLatest}`);
            this.isSyncingHistory = !isLatest;
            for (const chat of chats) this.addChat(chat);
            for (const contact of contacts) this.addContact(contact.id, contact);
            for (const message of messages) {
                if (message.key?.remoteJid) this.addMessage(message.key.remoteJid, message);
            }
        });

        ev.on('chats.upsert', (chats) => {
            for (const chat of chats) this.addChat(chat);
        });

        ev.on('chats.update', (updates) => {
            for (const update of updates) {
                const existing = this.chats.get(update.id);
                if (existing) {
                    this.chats.set(update.id, { ...existing, ...update });
                } else {
                    this.addChat(update);
                }
            }
        });

        ev.on('contacts.set', ({ contacts }) => {
            for (const contact of contacts) this.addContact(contact.id, contact);
        });

        ev.on('contacts.upsert', (contacts) => {
            for (const contact of contacts) this.addContact(contact.id, contact);
        });

        ev.on('contacts.update', (updates) => {
            for (const update of updates) {
                const existing = this.contacts[update.id] || {};
                this.contacts[update.id] = { ...existing, ...update };
            }
        });

        ev.on('messages.upsert', ({ messages: msgs }) => {
            for (const msg of msgs) {
                if (msg.key?.remoteJid) this.addMessage(msg.key.remoteJid, msg);
            }
        });
    }

    addChat(chat) {
        this.chats.set(chat.id, chat);
    }

    addContact(jid, contact) {
        this.contacts[jid] = contact;
    }

    addMessage(jid, message) {
        if (!this.messages[jid]) {
            this.messages[jid] = [];
        }
        this.messages[jid].push(message);
        if (this.messages[jid].length > 100) {
            this.messages[jid] = this.messages[jid].slice(-100);
        }
    }

    // Official-like method for loading messages
    async loadMessages(jid, count) {
        return (this.messages[jid] || []).slice(-count);
    }

    toJSON() {
        return {
            chats: Array.from(this.chats.entries()),
            contacts: this.contacts,
            messages: this.messages
        };
    }

    fromJSON(data) {
        if (data.chats) this.chats = new Map(data.chats);
        if (data.contacts) this.contacts = data.contacts;
        if (data.messages) this.messages = data.messages;
    }
}

const QR_LOG_INTERVAL_MS = 45000; // Ne loguer qu'une fois par 45 s par outil (Baileys renvoie un nouveau QR toutes les ~20-60 s)

class WhatsAppManager {
    constructor() {
        this.connections = new Map(); // toolId -> socket
        this.stores = new Map(); // toolId -> SimpleStore
        this.qrCodes = new Map(); // toolId -> qr code data URL
        this.statuses = new Map(); // toolId -> status
        this.syncStatuses = new Map(); // toolId -> sync status
        this.lastSyncTime = new Map(); // toolId -> last sync timestamp
        this.lidToPhoneMap = new Map(); // toolId -> Map<lid, phoneJid> - track LID to phone mappings
        this.lastQrLogTime = new Map(); // toolId -> timestamp du dernier log QR (éviter le spam)
        this.pendingReconnects = new Map(); // toolId -> timeoutId (pour annuler la reconnexion si l'outil est supprimé)
        this.storeIntervals = new Map(); // toolId -> intervalId
        this.connectingInProgress = new Set(); // toolId -> boolean (prevent simultaneous connects)
        this.processingIncomingIds = new Set(); // whatsapp_id -> boolean (prevent double processing)
        this.sentByAiIds = new Set(); // whatsapp_id -> boolean (messages we sent, to ignore in handleOutgoingMessage)
        this._queueDrainHandlerSet = false;
        this.redis = createRedisClient();
        this.outgoingQueues = new Map(); // toolId -> Promise (queues for sequential outgoing messages)
    }

    /**
     * Populate lidToPhoneMap from store.contacts (Baileys: contact.id can be LID or JID, contact.jid = phone, contact.lid = LID).
     * So we can resolve LID <-> phone for name lookup and profile picture.
     */
    ensureLidMapFromStore(toolId) {
        const store = this.stores.get(toolId);
        if (!store?.contacts) return;
        if (!this.lidToPhoneMap.has(toolId)) {
            this.lidToPhoneMap.set(toolId, new Map());
        }
        const lidMap = this.lidToPhoneMap.get(toolId);
        for (const [key, contactInfo] of Object.entries(store.contacts)) {
            // Contact keyed by phone JID with .lid -> map LID to phone
            if (key.endsWith('@s.whatsapp.net') && contactInfo?.lid) {
                lidMap.set(contactInfo.lid, normalizeJid(key));
            }
            // Contact keyed by LID with .jid -> map LID to phone (Baileys history/contacts.upsert often use id=LID)
            if (key.endsWith('@lid') && contactInfo?.jid && contactInfo.jid.endsWith('@s.whatsapp.net')) {
                lidMap.set(key, normalizeJid(contactInfo.jid));
            }
        }
    }

    async getAgentByToolId(toolId) {
        if (!toolId) return null;
        return await db.get('SELECT * FROM agents WHERE tool_id = ?', toolId) || null;
    }

    /**
     * Returns true if the tool still exists in DB (not deleted).
     * Use this before reconnecting to avoid reconnecting deleted tools.
     */
    async isToolStillValid(toolId) {
        if (!toolId) return false;
        const row = await db.get('SELECT id FROM tools WHERE id = ?', toolId);
        return !!row;
    }

    /**
     * Clear session from Redis for an agent
     */
    async clearSession(toolId) {
        // Formally close existing socket if any
        const existingSock = this.connections.get(toolId);
        if (existingSock) {
            try {
                existingSock.ev.removeAllListeners();
                existingSock.ws?.close();
                existingSock.end?.();
            } catch (e) { /* ignore */ }
            this.connections.delete(toolId);
        }

        const pendingId = this.pendingReconnects.get(toolId);
        if (pendingId) {
            clearTimeout(pendingId);
            this.pendingReconnects.delete(toolId);
        }

        // Clear interval for store saving
        const intervalId = this.storeIntervals.get(toolId);
        if (intervalId) {
            clearInterval(intervalId);
            this.storeIntervals.delete(toolId);
        }

        try {
            await clearBaileySession(this.redis, toolId);
            await this.redis.del(`baileys:store:${toolId}`);
            console.log(`[WhatsApp] Session and store cleared in Redis for tool ${toolId}`);
        } catch (err) {
            console.error(`[WhatsApp] Error clearing session in Redis:`, err.message);
        }

        // Clear in-memory state
        this.stores.delete(toolId);
        this.qrCodes.delete(toolId);
        this.lastQrLogTime.delete(toolId);
        this.statuses.delete(toolId);
        this.connectingInProgress.delete(toolId);
        this.outgoingQueues.delete(toolId);
    }

    async connect(toolId, forceNew = false) {
        try {
            // Check if tool is valid
            const tool = await db.get('SELECT * FROM tools WHERE id = ?', toolId);
            if (!tool) {
                this.clearSession(toolId);
                this.statuses.delete(toolId);
                return { error: 'Outil non trouvé', status: 'disconnected' };
            }

            // Check plan limits
            const user = await db.get('SELECT * FROM users WHERE id = ?', tool.user_id);
            if (user) {
                const { getPlan, getEffectivePlanName } = await import('../config/plans.js');
                const effectivePlanName = await getEffectivePlanName(user.plan, user);
                const plan = await getPlan(effectivePlanName);
                
                if (plan.limits.whatsapp_accounts <= 0) {
                    this.statuses.set(toolId, { status: 'error', message: 'Votre plan ne permet pas de connecter WhatsApp' });
                    return { error: 'Votre plan actuel ne permet pas de connecter WhatsApp. Veuillez passer à un plan supérieur.', status: 'disconnected' };
                }
            }

            // Official API check: initialize mock connection if enabled
            if (user?.whatsapp_official_api_enabled === 1) {
                console.log(`[WhatsApp] Official API enabled for user ${user.id}. Setting up mock connection.`);
                
                const config = tool.config ? JSON.parse(tool.config) : {};
                const { phoneNumberId, accessToken } = config;
                
                if (!phoneNumberId || !accessToken) {
                    this.statuses.set(toolId, { status: 'error', message: 'Veuillez configurer vos accès Meta API dans les paramètres.' });
                    return { error: 'Meta API non configuré dans les paramètres du compte.', status: 'disconnected' };
                }

                const mockSock = {
                    user: {
                        id: config.phoneNumber ? `${config.phoneNumber}@s.whatsapp.net` : `official-${toolId}@s.whatsapp.net`,
                        name: tool.label || 'Official API'
                    },
                    sendMessage: async (jid, content, options) => {
                        return await this.sendOfficialMessage(toolId, jid, content, options);
                    },
                    sendPresenceUpdate: async (type, jid) => {
                        return {};
                    },
                    onWhatsApp: async (jid) => {
                        const jids = Array.isArray(jid) ? jid : [jid];
                        return jids.map(j => ({ exists: true, jid: j }));
                    },
                    fetchMessageHistory: async (limit, options) => {
                        return [];
                    },
                    profilePictureUrl: async (jid, type) => {
                        return null;
                    },
                    logout: async () => {
                        return {};
                    },
                    ev: {
                        on: () => {},
                        off: () => {},
                        removeAllListeners: () => {},
                        emit: () => {}
                    }
                };

                this.connections.set(toolId, mockSock);
                
                await db.run("UPDATE tools SET status = 'connected', updated_at = CURRENT_TIMESTAMP WHERE id = ?", toolId);
                const agent = await this.getAgentByToolId(toolId);
                if (agent) {
                    await db.run("UPDATE agents SET whatsapp_connected = 1, whatsapp_number = ? WHERE id = ?", config.phoneNumber || 'Official', agent.id);
                }

                this.statuses.set(toolId, { status: 'connected', message: 'Connecté (Meta Cloud API)' });
                notifyWhatsAppStatus(toolId, { status: 'connected', message: 'Connecté (Meta Cloud API)' });
                
                return { message: 'Connexion Meta Cloud API réussie', status: 'connected' };
            }

            // If forceNew, clear the existing session first
            if (forceNew) {
                await this.clearSession(toolId);
            }

            // Ensure we don't have multiple sockets for the same toolId
            if (this.connections.has(toolId)) {
                console.log(`[WhatsApp] Killing previous socket for tool ${toolId} to ensure clean start`);
                const oldSock = this.connections.get(toolId);
                try { 
                    oldSock.ev.removeAllListeners(); 
                    if (oldSock.ws) {
                        oldSock.ws.close();
                        oldSock.ws.terminate?.();
                    }
                } catch(e){}
                this.connections.delete(toolId);
            }

            // Also clear existing store in memory
            this.stores.delete(toolId);

            // Check if already connecting (prevent overlapping)
            if (!forceNew && this.connectingInProgress.has(toolId)) {
                return { message: 'Connexion déjà en cours...', status: 'connecting' };
            }

            this.connectingInProgress.add(toolId);
            this.statuses.set(toolId, { status: 'connecting', message: 'Initialisation...' });
            notifyWhatsAppStatus(toolId, { status: 'connecting', message: 'Initialisation...' });

            const { state, saveCreds } = await useBaileyRedisState(this.redis, toolId);
            
            const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 2413, 1] }));

            // Create improved simple store for this agent
            const store = new SimpleStore();
            this.stores.set(toolId, store);
            
            // Load store from Redis
            try {
                const storeKey = `baileys:store:${toolId}`;
                const storeData = await this.redis.get(storeKey);
                if (storeData) {
                    store.fromJSON(JSON.parse(storeData));
                    console.log(`[WhatsApp] Loaded store from Redis for tool ${toolId}`);
                }
            } catch (err) {
                console.warn(`[WhatsApp] Could not load store from Redis for tool ${toolId}:`, err.message);
            }

            const sock = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, silentLogger)
                },
                printQRInTerminal: false,
                logger: silentLogger,
                browser: ['SEVEN T', 'Chrome', '120.0.0'],
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                markOnlineOnConnect: true,
                syncFullHistory: true,
                retryRequestDelayMs: 5000,
                getMessage: async (key) => {
                    const jid = key.remoteJid;
                    if (jid && store.messages[jid]) {
                        const msg = store.messages[jid].find(m => m.key.id === key.id);
                        if (msg) return msg.message || undefined;
                    }

                    // Database fallback: retrieve full proto.Message from pools or poll_recipients
                    try {
                        // 1. Try exact match by message ID
                        const row = await db.get(`
                            SELECT COALESCE(pr.wa_message_full, p.wa_message_full) as full_msg
                            FROM polls p
                            LEFT JOIN poll_recipients pr ON p.id = pr.poll_id AND pr.wa_message_id = ?
                            WHERE p.wa_message_id = ? OR pr.wa_message_id = ?
                        `, key.id, key.id, key.id);

                        if (row?.full_msg) {
                            return JSON.parse(row.full_msg);
                        }

                        // 2. If not found, try to find ANY recent poll in that conversation
                        // (Sometimes IDs change slightly or are reported differently)
                        const recentPoll = await db.get(`
                            SELECT wa_message_full FROM polls 
                            WHERE recipient_jid = ? 
                            ORDER BY created_at DESC LIMIT 1
                        `, jid);
                        
                        if (recentPoll?.wa_message_full) {
                            return JSON.parse(recentPoll.wa_message_full);
                        }
                    } catch (err) {
                        console.warn('[WhatsApp] getMessage database fallback failed:', err.message);
                    }

                    return undefined;
                }
            });

            this.connections.set(toolId, sock);

            // Wrap sendMessage to check and deduct credits
            const originalSendMessage = sock.sendMessage.bind(sock);
            sock.sendMessage = async (jid, content, options) => {
                const isActualMessage = content && (
                    content.text || 
                    content.image || 
                    content.audio || 
                    content.video || 
                    content.document || 
                    content.template || 
                    content.interactive || 
                    content.contacts
                );

                if (!isActualMessage) {
                    return await originalSendMessage(jid, content, options);
                }

                // Initialize queue for this tool if not present
                if (!this.outgoingQueues.has(toolId)) {
                    this.outgoingQueues.set(toolId, Promise.resolve());
                }

                const currentQueue = this.outgoingQueues.get(toolId);

                // Chain the new message sending function to the queue
                const sendPromise = currentQueue.then(async () => {
                    let userId = null;
                    try {
                        const agent = await db.get('SELECT user_id FROM agents WHERE tool_id = ?', toolId);
                        userId = agent?.user_id;
                        if (!userId) {
                            const tool = await db.get('SELECT user_id FROM tools WHERE id = ?', toolId);
                            userId = tool?.user_id;
                        }

                        if (userId) {
                            const hasCredits = await hasEnoughCredits(userId, 'whatsapp_message_sent');
                            if (!hasCredits) {
                                console.warn(`[WhatsApp] Blocked outgoing message to ${jid} (User ${userId}): Insufficient credits`);
                                throw new Error('Crédits insuffisants pour envoyer un message WhatsApp');
                            }
                        }
                    } catch (e) {
                        if (e.message.includes('Crédits insuffisants')) throw e;
                        console.error('[WhatsApp] Checking credits error:', e);
                    }

                    // Apply spintax and micro-randomization to text or caption to prevent content fingerprints
                    if (content.text && typeof content.text === 'string') {
                        content.text = applyAntiBanRandomization(content.text);
                    } else if (content.text && typeof content.text.text === 'string') {
                        content.text.text = applyAntiBanRandomization(content.text.text);
                    }
                    if (content.caption && typeof content.caption === 'string') {
                        content.caption = applyAntiBanRandomization(content.caption);
                    }

                    // Add simulation of presence (typing or recording audio)
                    if (!options?.noDelay) {
                        try {
                            const presenceType = (content.audio || content.audioMessage) ? 'recording' : 'composing';
                            await sock.sendPresenceUpdate(presenceType, jid);
                        } catch (e) {
                            console.warn(`[WhatsApp] Could not send presence update:`, e.message);
                        }

                        // Human-like delay: baseline 3-5 seconds + extra based on message length (e.g. 40ms per character)
                        let textLength = 0;
                        if (typeof content.text === 'string') {
                            textLength = content.text.length;
                        } else if (content.text && typeof content.text.text === 'string') {
                            textLength = content.text.text.length;
                        } else if (content.caption) {
                            textLength = content.caption.length;
                        }

                        const baselineDelay = Math.floor(Math.random() * 2000) + 3000; // 3-5 seconds
                        const typingSpeedDelay = Math.min(textLength * 40, 8000); // max 8s extra delay
                        const delay = baselineDelay + typingSpeedDelay;

                        console.log(`[WhatsApp] Simulating presence/typing (${delay}ms) to ${jid}`);
                        await new Promise(resolve => setTimeout(resolve, delay));

                        try {
                            await sock.sendPresenceUpdate('paused', jid);
                        } catch (e) {}
                    }

                    // Send the actual message
                    const result = await originalSendMessage(jid, content, options);

                    // Deduct credits asynchronously if successful
                    if (result?.key?.id && userId) {
                        deductCredits(userId, 'whatsapp_message_sent', 1, {
                            whatsapp_id: result.key.id,
                            jid: jid,
                            type: content.text ? 'text' : (content.image ? 'image' : 'media')
                        }).catch(err => console.error('[WhatsApp] Deducting credit error:', err));
                    }

                    // Post-send cooldown jitter to avoid consecutive burst triggers
                    if (!options?.noDelay) {
                        const cooldown = Math.floor(Math.random() * 4000) + 2000; // 2-6 seconds
                        console.log(`[WhatsApp] Post-send cooldown: ${cooldown}ms`);
                        await new Promise(resolve => setTimeout(resolve, cooldown));
                    }

                    return result;
                });

                // Update the queue to chain off the completion of sendPromise (even on failure)
                this.outgoingQueues.set(toolId, sendPromise.catch(() => {}));

                // Return the actual result (or propagate error) to the caller
                return await sendPromise;
            };

            this.stores.set(toolId, store);
            this.connections.set(toolId, sock);
            
            // BIND STORE TO SOCKET EVENTS
            store.bind(sock.ev);

            // Periodically save store to Redis
            const storeInterval = setInterval(async () => {
                try {
                    const storeKey = `baileys:store:${toolId}`;
                    await this.redis.set(storeKey, JSON.stringify(store.toJSON()), 'EX', 90 * 24 * 3600);
                } catch (err) {
                    console.error(`[WhatsApp] Error saving store to Redis for tool ${toolId}:`, err.message);
                }
            }, 60000); // More relaxed interval for Redis
            this.storeIntervals.set(toolId, storeInterval);

            // Listen for contact updates to keep Database in sync
            sock.ev.on('contacts.upsert', async (contacts) => {
                console.log(`[WhatsApp] contacts.upsert event with ${contacts.length} contacts`);
                for (const contact of contacts) {
                    console.log(`[WhatsApp] Contact upsert: ${contact.id} - name: "${contact.name || ''}", notify: "${contact.notify || ''}"`);
                    const agent = await this.getAgentByToolId(toolId);
                    this.ensureLidMapFromStore(toolId);
                    if (agent) {
                        void this.updateContactInDB(agent.id, contact);
                    }
                }
            });

            sock.ev.on('contacts.update', async (updates) => {
                console.log(`[WhatsApp] contacts.update event with ${updates.length} updates`);
                for (const update of updates) {
                    console.log(`[WhatsApp] Contact update: ${update.id} - notify: "${update.notify || ''}", verifiedName: "${update.verifiedName || ''}"`);
                    const agent = await this.getAgentByToolId(toolId);
                    this.ensureLidMapFromStore(toolId);
                    if (agent) {
                        await this.updateContactInDB(agent.id, update);
                    }
                }
            });

            // Handle connection updates
            sock.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, qr } = update;

                if (qr) {
                    // Generate QR code as data URL (Baileys envoie un nouveau QR périodiquement tant que personne n'a scanné)
                    try {
                        const qrDataUrl = await QRCode.toDataURL(qr);
                        this.qrCodes.set(toolId, qrDataUrl);
                        this.statuses.set(toolId, { status: 'qr', message: 'Scannez le QR code' });
                        notifyWhatsAppQR(toolId, qrDataUrl);
                        notifyWhatsAppStatus(toolId, { status: 'qr', message: 'Scannez le QR code' });
                        const now = Date.now();
                        if (!this.lastQrLogTime.get(toolId) || now - this.lastQrLogTime.get(toolId) >= QR_LOG_INTERVAL_MS) {
                            this.lastQrLogTime.set(toolId, now);
                            console.log(`[WhatsApp] QR code généré pour l'outil ${toolId} (renouvelé automatiquement jusqu'au scan)`);
                        }
                    } catch (qrErr) {
                        console.error(`[WhatsApp] QR Generation error for tool ${toolId}:`, qrErr.message);
                    }
                }
                
                // Track the connection immediately
                if (!this.connections.has(toolId)) {
                    this.connections.set(toolId, sock);
                }

                if (connection === 'open') {
                    this.qrCodes.delete(toolId);
                    this.lastQrLogTime.delete(toolId);
                    const phoneNumber = sock.user?.id?.split(':')[0] || '';
                    
                    // Update tool status and meta
                    await db.run('UPDATE tools SET status = ?, meta = ? WHERE id = ?', 'connected', JSON.stringify({ phone: phoneNumber, name: sock.user?.name || null }), toolId);
                    
                    let agent = await this.getAgentByToolId(toolId);
                    
                    // --- AUTO-REPAIR ASSOCIATION ---
                    if (!agent) {
                        console.log(`[WhatsApp] No agent found for tool ${toolId}. Attempting auto-repair...`);
                        const tool = await db.get('SELECT user_id FROM tools WHERE id = ?', toolId);
                        if (tool) {
                            // Try to find an agent for this user that matches this phone number OR has no tool assigned
                            let candidate = await db.get('SELECT * FROM agents WHERE user_id = ? AND whatsapp_number = ?', tool.user_id, phoneNumber);
                            if (!candidate) {
                                candidate = await db.get('SELECT * FROM agents WHERE user_id = ? AND (tool_id IS NULL OR tool_id = \'\') LIMIT 1', tool.user_id);
                            }
                            
                            if (candidate) {
                                console.log(`[WhatsApp] Auto-repair: Linking tool ${toolId} to agent "${candidate.name}" (${candidate.id})`);
                                await db.run('UPDATE agents SET tool_id = ?, whatsapp_connected = 1, whatsapp_number = ? WHERE id = ?', toolId, phoneNumber, candidate.id);
                                agent = candidate;
                            } else {
                                console.warn(`[WhatsApp] Auto-repair failed: No suitable agent found for user ${tool.user_id}`);
                            }
                        }
                    } else {
                        await db.run('UPDATE agents SET whatsapp_connected = 1, whatsapp_number = ? WHERE id = ?', phoneNumber, agent.id);
                    }
                    
                    this.statuses.set(toolId, { 
                        status: 'connected', 
                        message: 'Connecté',
                        phoneNumber,
                        name: sock.user?.name,
                        isSyncing: store.isSyncingHistory
                    });
                    notifyWhatsAppStatus(toolId, { 
                        status: 'connected', 
                        message: 'Connecté',
                        phoneNumber,
                        name: sock.user?.name,
                        isSyncing: store.isSyncingHistory
                    });
                    console.log(`[WhatsApp] Connected for tool ${toolId}: ${phoneNumber}`);

                    // Sync existing conversations in background to catch any missed messages
                    setTimeout(() => {
                        this.syncExistingConversations(toolId).catch(err => {
                            console.error(`[WhatsApp] Background sync error:`, err.message);
                        });
                    }, 5000); // Wait 5 seconds for connection to stabilize
                }

                if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    const errorMessage = lastDisconnect?.error?.message || 'Unknown reason';
                    
                    // ONLY reconnect if it's a legitimate connection drop (code is present) 
                    // and NOT a logout/auth failure. If statusCode is undefined, it's a crash.
                    const shouldReconnect = statusCode && 
                                           statusCode !== DisconnectReason.loggedOut && 
                                           statusCode !== 401 &&
                                           !errorMessage.includes('reading \'public\'');

                    console.log(`[WhatsApp] Connection closed for tool ${toolId}. Status: ${statusCode || 'CRASH'}, ShouldReconnect: ${shouldReconnect}, Reason: ${errorMessage}`);

                    // Clean up connection from memory
                    this.connections.delete(toolId);

                    // Clear interval for store saving
                    const intervalId = this.storeIntervals.get(toolId);
                    if (intervalId) {
                        clearInterval(intervalId);
                        this.storeIntervals.delete(toolId);
                    }

                    if (shouldReconnect) {
                        // Keep QR code if we have one during a mere connection drop
                        const toolIdForTimeout = toolId;
                        
                        // IMPORTANT: Clear any existing pending reconnect for this tool ID
                        const existingTimeout = this.pendingReconnects.get(toolIdForTimeout);
                        if (existingTimeout) {
                            clearTimeout(existingTimeout);
                            this.pendingReconnects.delete(toolIdForTimeout);
                        }

                        // If we already manually trigger a new connect, don't overlap with reconnect loop
                        if (this.connectingInProgress.has(toolIdForTimeout)) {
                            console.log(`[WhatsApp] Skipping reconnect for tool ${toolIdForTimeout} (connection already in progress)`);
                            return;
                        }

                        const valid = await this.isToolStillValid(toolIdForTimeout);
                        if (!valid) {
                            this.qrCodes.delete(toolId);
                            this.statuses.delete(toolIdForTimeout);
                            this.stores.delete(toolIdForTimeout);
                            return;
                        }

                        this.statuses.set(toolId, { status: 'reconnecting', message: 'Reconnexion...' });
                        notifyWhatsAppStatus(toolId, { status: 'reconnecting', message: 'Reconnexion...' });
                        await db.run('UPDATE tools SET status = ? WHERE id = ?', 'reconnecting', toolId);
                        console.log(`[WhatsApp] Reconnecting tool ${toolId} in 5s...`);

                        const timeoutId = setTimeout(async () => {
                            this.pendingReconnects.delete(toolIdForTimeout);
                            const stillValid = await this.isToolStillValid(toolIdForTimeout);
                            if (!stillValid) {
                                this.statuses.delete(toolIdForTimeout);
                                this.stores.delete(toolIdForTimeout);
                                return;
                            }
                            await this.connect(toolIdForTimeout);
                        }, 5000);
                        this.pendingReconnects.set(toolIdForTimeout, timeoutId);
                    } else {
                        // AUTH FAILURE, LOGOUT or PERMANENT DISCONNECT
                        this.qrCodes.delete(toolId);
                        this.lastQrLogTime.delete(toolId);

                        // Log admin anomaly for unexpected disconnect
                        try {
                            const agentInfo = await this.getAgentByToolId(toolId);
                            const toolInfo = await db.get('SELECT user_id FROM tools WHERE id = ?', toolId);
                            if (agentInfo) {
                                adminAnomaliesService.logWhatsAppDisconnect(
                                    agentInfo.user_id, 
                                    agentInfo.id, 
                                    agentInfo.name, 
                                    errorMessage
                                );
                            } else if (toolInfo?.user_id) {
                                adminAnomaliesService.logWhatsAppDisconnect(
                                    toolInfo.user_id,
                                    null,
                                    'Outil WhatsApp',
                                    errorMessage
                                );
                            }
                        } catch (e) { /* ignore */ }
                        
                        // IMPORTANT: Clear session data if it's an authentication error or logout
                        if (statusCode === 401 || statusCode === DisconnectReason.loggedOut) {
                            const wasConnecting = this.statuses.get(toolId)?.status === 'connecting' || this.statuses.get(toolId)?.status === 'qr';
                            await this.clearSession(toolId);
                            
                            // If this happened while we were trying to connect, retry once automatically
                            // to get a fresh QR code from a clean state.
                            if (wasConnecting) {
                                console.log(`[WhatsApp] Auto-retrying clean connection for tool ${toolId} after auth failure`);
                                this.statuses.set(toolId, { status: 'connecting', message: 'Initialisation nouvelle session...' });
                                setTimeout(() => this.connect(toolId).catch(() => {}), 1500);
                                return; 
                            }
                        } else {
                            this.stores.delete(toolId);
                        }

                        this.statuses.set(toolId, { status: 'disconnected', message: 'Déconnecté' });
                        notifyWhatsAppStatus(toolId, { status: 'disconnected', message: 'Déconnecté' });
                        await db.run('UPDATE tools SET status = ?, meta = ? WHERE id = ?', 'disconnected', JSON.stringify({}), toolId);
                        const agent = await this.getAgentByToolId(toolId);
                        if (agent) {
                            await db.run('UPDATE agents SET whatsapp_connected = 0, whatsapp_number = NULL WHERE id = ?', agent.id);
                        }
                        console.log(`[WhatsApp] Internal logout processed for tool ${toolId}`);
                    }
                }
            });

            // Save credentials
            sock.ev.on('creds.update', saveCreds);

            // Handle incoming messages (queue: debounce + mutex per conversation)
            if (!this._queueDrainHandlerSet) {
                conversationMessageQueue.setDrainHandler((tId, cId, batch) => this.handleBatchDrain(tId, cId, batch));
                this._queueDrainHandlerSet = true;
            }
            sock.ev.on('messages.upsert', async ({ messages, type }) => {
                console.log(`[WhatsApp] messages.upsert event - type: ${type}, count: ${messages.length}`);
                
                // Process both 'notify' (real-time) and 'append' (sync) messages
                if (type !== 'notify' && type !== 'append') return;

                for (const message of messages) {
                    // Check for poll votes arriving in upsert (un-aggregated)
                    if (message.message?.pollUpdateMessage) {
                        const voterJid = message.key.remoteJid;
                        const pollKey = message.message.pollUpdateMessage.pollCreationMessageKey;
                        console.log(`[PollDebug] Detect raw pollUpdateMessage in upsert from ${voterJid} for poll ${pollKey?.id}`);
                        
                        if (pollKey?.id) {
                            // Construct a fake update object to pass to handlePollUpdate
                            this.handlePollUpdate(toolId, pollKey, [message]).catch(e => {
                                console.error('[PollDebug] Error in handlePollUpdate from upsert:', e.message);
                            });
                        }
                    }
                    await this.handleIncomingMessage(toolId, sock, message, type);
                }
            });

            // Handle poll vote updates
            sock.ev.on('messages.update', async (updates) => {
                console.log(`[WhatsApp] messages.update event received: ${updates.length} updates`);
                for (const { key, update } of updates) {
                    console.log(`[PollDebug] Update for MsgID: ${key.id}, Fields: ${Object.keys(update).join(', ')}`);
                    if (!update.pollUpdates) continue;
                    await this.handlePollUpdate(toolId, key, update.pollUpdates);
                }
            });
 
             this.connectingInProgress.delete(toolId);
             return { message: 'Connexion initiée', status: 'connecting' };
         } catch (error) {
             this.connectingInProgress.delete(toolId);
             console.error(`[WhatsApp] Connection error for tool ${toolId}:`, error);
             this.statuses.set(toolId, { status: 'error', message: error.message });
             throw error;
         }
     }
 
    /**
     * Reusable logic to handle poll votes (updates)
     */
    async handlePollUpdate(toolId, key, pollUpdates) {
        try {
            const jid = key.remoteJid;
            const store = this.stores.get(toolId);
            const sock = this.connections.get(toolId);
            if (!sock) return;

            const meId = sock.user?.id;
            const meIdNormalised = jidNormalizedUser(meId);

            // 1. Fetch poll from DB and original poll creation message FIRST
            //    We need messageContextInfo.messageSecret (pollEncKey) for decryption
            console.log(`[PollDebug] Processing poll update for message ID: ${key.id}`);

            let pollRow = await db.get(`
                SELECT p.id, COALESCE(pr.wa_message_full, p.wa_message_full) as wa_message_full 
                FROM polls p
                LEFT JOIN poll_recipients pr ON p.id = pr.poll_id AND pr.wa_message_id = ?
                WHERE p.wa_message_id = ? 
                   OR pr.wa_message_id = ?
            `, key.id, key.id, key.id);

            if (!pollRow) {
                console.warn(`[PollDebug] No poll found in DB for message ID: ${key.id}`);
                return;
            }

            // Try store first, then DB
            let pollCreationMessage;
            if (jid && store?.messages?.[jid]) {
                const raw = store.messages[jid].find(m => m.key.id === key.id);
                if (raw) pollCreationMessage = raw.message;
            }
            if (!pollCreationMessage && pollRow.wa_message_full) {
                try {
                    pollCreationMessage = JSON.parse(pollRow.wa_message_full);
                } catch (e) {
                    console.error(`[PollDebug] Failed to parse poll_message_full:`, e.message);
                }
            }
            if (!pollCreationMessage) {
                console.warn(`[PollDebug] Could not retrieve original poll message for cryptography`);
                return;
            }

            // Extract pollEncKey = messageContextInfo.messageSecret from the creation message
            let pollEncKey = pollCreationMessage?.messageContextInfo?.messageSecret;
            if (!pollEncKey) {
                console.warn(`[PollDebug] Missing messageSecret (pollEncKey) in poll creation message`);
                return;
            }
            // May be a base64 string when parsed from JSON (DB), needs to be a Buffer
            if (typeof pollEncKey === 'string') {
                pollEncKey = Buffer.from(pollEncKey, 'base64');
            } else if (!(pollEncKey instanceof Buffer)) {
                pollEncKey = Buffer.from(pollEncKey);
            }
            console.log(`[PollDebug] Got pollEncKey (${pollEncKey.length} bytes) from creation message`);

            // 2. Normalize poll updates — decrypt if raw from messages.upsert
            // Based on the actual Baileys source (process-message.js, commented-out block)
            const normalizedUpdates = [];
            for (const update of pollUpdates) {
                if (update.message?.pollUpdateMessage) {
                    // Raw WAMessage from messages.upsert — decrypt manually
                    const pollUpdateMsg = update.message.pollUpdateMessage;

                    if (!pollUpdateMsg.vote?.encPayload) {
                        console.warn(`[PollDebug] Missing vote.encPayload for ${update.key?.id}, skipping`);
                        continue;
                    }

                    // pollCreatorJid: if the original poll was sent by us, use our normalised JID
                    const creationKey = pollUpdateMsg.pollCreationMessageKey || key;
                    const pollCreatorJid = creationKey.fromMe
                        ? meIdNormalised
                        : (creationKey.participant || creationKey.remoteJid || '');

                    // pollCreatorJid: build candidates. In LID chats, the voter's phone might use our LID as the creator!
                    const sock = this.connections.get(toolId);
                    const myLid = sock?.authState?.creds?.me?.lid 
                        ? `${sock.authState.creds.me.lid.split(':')[0]}@lid` 
                        : null;
                    
                    const creatorCandidates = [...new Set([
                        meIdNormalised,
                        myLid
                    ].filter(Boolean))];

                    this.ensureLidMapFromStore(toolId);
                    const tidLidMap = this.lidToPhoneMap.get(toolId);
                    
                    const altVoterJid = update.key.participantAlt || update.key.remoteJidAlt;
                    const voterJidFromMap = update.key.remoteJid?.endsWith('@lid') ? tidLidMap?.get(update.key.remoteJid) : null;
                    
                    // Build voter candidate list
                    const voterJidCandidates = [...new Set([
                        altVoterJid, // from Baileys getKeyAuthor
                        update.key.senderPn,
                        voterJidFromMap,
                        update.key.remoteJid,
                        update.key.remoteJid.endsWith('@lid') ? update.key.remoteJid.replace('@lid', '@s.whatsapp.net') : null,
                    ].filter(Boolean))];

                    console.log(`[PollDebug] --- DECRYPTION DIAGNOSTICS ---`);
                    console.log(`[PollDebug] pollEncKey (hex): ${pollEncKey.toString('hex')}`);
                    console.log(`[PollDebug] meLid: ${myLid}`);
                    console.log(`[PollDebug] Trying Creator JIDs: ${creatorCandidates.join(', ')}`);
                    console.log(`[PollDebug] Trying Voter JIDs: ${voterJidCandidates.join(', ')}`);

                    let voteMsg = null;
                    let successVoterJid = null;
                    let successCreatorJid = null;

                    for (const candCreator of creatorCandidates) {
                        for (const candVoter of voterJidCandidates) {
                            try {
                                voteMsg = decryptPollVote(pollUpdateMsg.vote, {
                                    pollEncKey,
                                    pollCreatorJid: candCreator,
                                    pollMsgId: key.id,
                                    voterJid: candVoter
                                });
                                successVoterJid = candVoter;
                                successCreatorJid = candCreator;
                                break;
                            } catch (e) {
                                // Ignore
                            }
                        }
                        if (voteMsg) break;
                    }

                    if (voteMsg && successVoterJid) {
                        console.log(`[PollDebug] --- SUCCESS --- Decrypted vote with Creator=${successCreatorJid}, Voter=${successVoterJid}`);
                        // Store the resolved PN in lidMap for future use
                        if (update.key.remoteJid.endsWith('@lid') && !voterJidFromMap) {
                            tidLidMap?.set(update.key.remoteJid, successVoterJid);
                        }
                        // Format expected by getAggregateVotesInPollMessage
                        normalizedUpdates.push({
                            pollUpdateMessageKey: update.key,
                            vote: voteMsg,
                            senderTimestampMs: pollUpdateMsg.senderTimestampMs
                        });
                    } else {
                        console.warn(`[PollDebug] All decryption attempts failed for ${update.key?.id}`);
                    }
                } else {
                    // Already-decrypted format from messages.update (Baileys processed it internally)
                    normalizedUpdates.push(update);
                }
            }

            if (normalizedUpdates.length === 0) {
                console.warn(`[PollDebug] No valid decrypted updates to process`);
                return;
            }

            // 3. Aggregate votes using Baileys utility
            console.log(`[PollDebug] Aggregating ${normalizedUpdates.length} update(s) for poll ${key.id}`);
            const aggregatedVotes = getAggregateVotesInPollMessage({
                message: pollCreationMessage,
                pollUpdates: normalizedUpdates
            });

            console.log(`[PollDebug] aggregatedVotes:`, JSON.stringify(aggregatedVotes));

            if (aggregatedVotes.length === 0) {
                console.warn(`[PollDebug] Aggregation returned 0 options.`);
                return;
            }

            // 4. Record votes with LID-to-Phone resolution
            const votesByVoter = new Map();
            this.ensureLidMapFromStore(toolId);
            const lidMap = this.lidToPhoneMap.get(toolId);

            for (const option of aggregatedVotes) {
                for (let voterJid of option.voters) {
                    if (voterJid.endsWith('@lid') && lidMap?.has(voterJid)) {
                        voterJid = lidMap.get(voterJid);
                    }
                    if (!votesByVoter.has(voterJid)) votesByVoter.set(voterJid, new Set());
                    votesByVoter.get(voterJid).add(option.name);
                }
            }

            for (const [voterJid, optionsSet] of votesByVoter.entries()) {
                const selectedOptions = Array.from(optionsSet);
                console.log(`[PollDebug] Recording vote from ${voterJid} for options: ${selectedOptions.join(', ')}`);
                await db.run(`
                    INSERT INTO poll_votes (poll_id, voter_jid, selected_options, voted_at)
                    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT (poll_id, voter_jid) 
                    DO UPDATE SET 
                        selected_options = EXCLUDED.selected_options,
                        voted_at = EXCLUDED.voted_at
                `, pollRow.id, voterJid, JSON.stringify(selectedOptions));
            }

            // 5. Recompute and store full results
            const allVotes = await db.all('SELECT voter_jid, selected_options FROM poll_votes WHERE poll_id = ?', pollRow.id);
            const pollData = pollCreationMessage.pollCreationMessage || pollCreationMessage.pollCreationMessageV2 || pollCreationMessage.pollCreationMessageV3;
            const pollOptions = pollData?.options?.map(o => o.optionName) || [];

            const resultsMap = new Map();
            pollOptions.forEach(opt => resultsMap.set(opt, { name: opt, count: 0, voters: [] }));
            for (const vote of allVotes) {
                try {
                    const selected = JSON.parse(vote.selected_options);
                    if (Array.isArray(selected)) {
                        for (const optName of selected) {
                            if (resultsMap.has(optName)) {
                                const r = resultsMap.get(optName);
                                r.count++;
                                r.voters.push(vote.voter_jid);
                            }
                        }
                    }
                } catch (e) {}
            }

            const results = Array.from(resultsMap.values());
            await db.run(
                'UPDATE polls SET results = ?, total_votes = ? WHERE id = ?',
                JSON.stringify(results), allVotes.length, pollRow.id
            );

            console.log(`[WhatsApp] Poll ${pollRow.id} updated: ${allVotes.length} voters`);
        } catch (e) {
            console.error('[PollDebug] Error in handlePollUpdate:', e.message, e.stack?.split('\n').slice(0,3).join(' | '));
        }
    }

    /**
     * Reception only: resolve sender, conversation, agent, extract text/media, duplicate check.
     * Does NOT save to DB. Returns { payload, context, audioTranscriptionFailed } or null.
     */
    async processReceptionOnly(toolId, sock, message, type) {
        try {
            const rawSender = message.key?.remoteJid;
            const senderPn = message.key?.senderPn;
            const fromMe = message.key?.fromMe;
            let sender = rawSender;
            if (rawSender?.endsWith('@lid') && senderPn) {
                sender = senderPn;
                if (!this.lidToPhoneMap.has(toolId)) this.lidToPhoneMap.set(toolId, new Map());
                this.lidToPhoneMap.get(toolId).set(rawSender, senderPn);
            }
            if (!message.message) return null;
            if (fromMe) {
                await this.handleOutgoingMessage(toolId, message, sender);
                return null;
            }
            const agent = await this.getAgentByToolId(toolId);
            if (!agent) return null;
            const agentId = agent.id;
            if (!sender) return null;
            if (sender === 'status@broadcast' || sender.includes('broadcast')) return null;
            let messageText = this.extractMessageText(message);
            if (!messageText) return null;
            const contactNumber = sender.split('@')[0];
            let skipAI = false;

            // ==================== SYSTEM WHATSAPP EXCLUSION ====================
            const systemNumberRow = await db.get('SELECT value FROM platform_settings WHERE key = ?', 'system_whatsapp_number');
            const systemNumber = systemNumberRow?.value?.replace(/\D/g, '');
            if (systemNumber && contactNumber === systemNumber) {
                console.log(`[WhatsApp] Message from System WhatsApp (${contactNumber}), marking to skip AI reply`);
                skipAI = true;
            }
            
            // Resolve contact name with priority (like whatsapp.js.old.2):
            // 1. Name saved in phone (contact in WhatsApp/store)
            // 2. If number not in contacts: pushName = name set at WhatsApp account creation
            // 3. Phone number as fallback
            const store = this.stores.get(toolId);
            this.ensureLidMapFromStore(toolId);
            let savedContact = store?.contacts?.[sender];
            // Store is often keyed by LID: try rawSender when message came with LID
            if (!savedContact && rawSender?.endsWith('@lid') && store?.contacts?.[rawSender]) {
                savedContact = store.contacts[rawSender];
            }
            if (!savedContact && store?.contacts && this.lidToPhoneMap.get(toolId)) {
                const normSender = normalizeJid(sender);
                for (const [lid, phoneJid] of this.lidToPhoneMap.get(toolId).entries()) {
                    if (phoneJid === sender || normalizeJid(phoneJid) === normSender) {
                        savedContact = store.contacts[lid];
                        break;
                    }
                }
            }
            const whatsappContactName = savedContact?.name || savedContact?.notify || savedContact?.verifiedName;
            const pushName = message.pushName;
            // notify = nom affiché par WhatsApp (même chose que pushName, souvent dans le store après contacts.update)
            const notifyFromStore = savedContact?.notify;

            // Resolve LID to phone JID when known so we use the same conversation as other messages from this contact
            if (sender?.endsWith('@lid')) {
                const phoneJid = this.lidToPhoneMap.get(toolId)?.get(sender);
                if (phoneJid) sender = phoneJid;
            }
            if (sender?.endsWith('@s.whatsapp.net')) {
                sender = normalizeJid(sender);
            }
            const contactNumberForConv = sender?.split('@')[0] ?? contactNumber;
            // For sending replies: use LID if the incoming message was from LID (required for delivery in new WhatsApp protocol)
            const replyToJidForSend = (message.key?.remoteJid && String(message.key.remoteJid).endsWith('@lid')) ? message.key.remoteJid : sender;

            // Get or create conversation (needed to fallback to saved push_name for display name)
            const normSender = normalizeJid(sender);
            let conversation = await db.get('SELECT * FROM conversations WHERE agent_id = ? AND (contact_jid = ? OR contact_jid = ?)', agentId, sender, normSender);
            // Name priority: 1) saved in phone (store.name or DB saved_contact_name), 2) pushName from message or notify from store or saved push_name/notify_name, 3) number
            let contactName = savedContact?.name || conversation?.saved_contact_name || pushName || notifyFromStore || conversation?.push_name || conversation?.notify_name || contactNumber;
            console.log(`[WhatsApp] Message from ${contactName} (pushName: ${pushName || 'none'}, notify: ${notifyFromStore || 'none'}, saved: ${savedContact?.name || conversation?.saved_contact_name || 'none'}): ${messageText.substring(0, 50)}...`);

            const createdAt = message.messageTimestamp
                ? new Date(Number(message.messageTimestamp) * 1000).toISOString()
                : new Date().toISOString();

            // Detect Status Reply and Quoted Message
            const contextInfo = message.message?.extendedTextMessage?.contextInfo 
                || message.message?.imageMessage?.contextInfo
                || message.message?.videoMessage?.contextInfo
                || message.message?.audioMessage?.contextInfo
                || message.message?.documentMessage?.contextInfo;

            const isStatusReply = contextInfo?.remoteJid === 'status@broadcast' ? 1 : 0;
            let quotedContent = null;
            let quotedMsgId = null;
            if (contextInfo?.quotedMessage) {
                quotedContent = this.extractMessageText({ message: contextInfo.quotedMessage });
                quotedMsgId = contextInfo.stanzaId || null;
            }

            // ==================== CHECK BLACKLIST ====================
            const isBlacklisted = await db.get('SELECT id FROM blacklist WHERE agent_id = ? AND contact_jid = ?', agentId, sender);
            if (isBlacklisted) {
                console.log(`[WhatsApp] Contact ${contactName} is blacklisted, ignoring message`);
                return null;
            }

            // Extract additional contact info from message
            const verifiedBizName = message.verifiedBizName || null;
            const isBusiness = !!verifiedBizName;

            const isNew = !conversation;
            if (!conversation) {
                const convId = uuidv4();
                await db.run(`
                    INSERT INTO conversations (id, agent_id, contact_jid, contact_name, contact_number, push_name, notify_name, is_business, verified_biz_name, last_message_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                `, convId, agentId, normSender || sender, contactName, normalizeIvorianPhone(contactNumberForConv), pushName || null, savedContact?.notify || null, isBusiness ? 1 : 0, verifiedBizName);
                conversation = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
                console.log(`[WhatsApp] New conversation created for ${contactName}`);
                
                // Internal notification
                notificationService.notifyNewConversation(agent.user_id, contactName, convId);
                
                // Emit socket event to update conversation list in real-time
                void notifyConversationUpdate(convId, null, agent.user_id, {
                    ...conversation,
                    agent_name: agent.name
                });

                // Trigger workflow: new_conversation
                void enqueueWorkflow('new_conversation', {
                    conversationId: convId,
                    agentId,
                    userId: agent.user_id,
                    contactJid: sender,
                    contactName,
                    contactNumber: contactNumberForConv
                }, agentId, agent.user_id);
            } else {
                // Only update contact_name if:
                // - Current name is just the phone number (no name was set)
                // - Or we have a better name (from WhatsApp contacts)
                const currentName = conversation.contact_name;
                const isCurrentNameJustNumber = currentName === contactNumber || !currentName;
                const hasBetterName = whatsappContactName && whatsappContactName !== contactNumber;

                const useMessageTimestampForLastMessage = type === 'append' && message.messageTimestamp && createdAt > (conversation.last_message_at || '');
                const updateFields = [useMessageTimestampForLastMessage ? 'last_message_at = ?' : 'last_message_at = CURRENT_TIMESTAMP'];
                const updateValues = useMessageTimestampForLastMessage ? [createdAt] : [];
                
                if (isCurrentNameJustNumber || hasBetterName) {
                    updateFields.push('contact_name = ?');
                    updateValues.push(contactName);
                }
                
                if (pushName && pushName !== conversation.push_name) {
                    updateFields.push('push_name = ?');
                    updateValues.push(pushName);
                }
                if (notifyFromStore && notifyFromStore !== conversation.push_name) {
                    updateFields.push('notify_name = ?');
                    updateValues.push(notifyFromStore);
                    if (!pushName) {
                        updateFields.push('push_name = ?');
                        updateValues.push(notifyFromStore);
                    }
                }
                if (verifiedBizName) {
                    updateFields.push('verified_biz_name = ?', 'is_business = 1');
                    updateValues.push(verifiedBizName);
                }
                
                updateValues.push(conversation.id);
                await db.run(`UPDATE conversations SET ${updateFields.join(', ')} WHERE id = ?`, ...updateValues);
            }

            // Deferred: after contacts.update may have run, refresh name from store (Baileys sets notify from pushName)
            const convIdForDeferred = conversation.id;
            const senderForDeferred = sender;
            const rawSenderForDeferred = rawSender;
            const contactNumberForDeferred = contactNumber;
            setImmediate(async () => {
                try {
                    const storeLater = this.stores.get(toolId);
                    if (!storeLater?.contacts) return;
                    let c = storeLater.contacts[senderForDeferred] || (rawSenderForDeferred && storeLater.contacts[rawSenderForDeferred]);
                    if (!c && this.lidToPhoneMap.get(toolId)) {
                        for (const [lid, phoneJid] of this.lidToPhoneMap.get(toolId).entries()) {
                            if (phoneJid === senderForDeferred) {
                                c = storeLater.contacts[lid];
                                break;
                            }
                        }
                    }
                    const savedName = c?.name;
                    const notifyName = c?.notify || c?.verifiedName;
                    const conv = await db.get('SELECT id, contact_name, saved_contact_name FROM conversations WHERE id = ?', convIdForDeferred);
                    if (!conv) return;

                    if (savedName && savedName !== contactNumberForDeferred) {
                        await db.run('UPDATE conversations SET saved_contact_name = ?, contact_name = ? WHERE id = ?', savedName, savedName, convIdForDeferred);
                        console.log(`[WhatsApp] Deferred saved name update for conversation ${convIdForDeferred}: ${savedName}`);
                    } else if (notifyName) {
                        await db.run('UPDATE conversations SET push_name = ?, notify_name = ? WHERE id = ?', notifyName, notifyName, convIdForDeferred);
                        if (!conv.saved_contact_name && (!conv.contact_name || conv.contact_name === contactNumberForDeferred)) {
                            await db.run('UPDATE conversations SET contact_name = ? WHERE id = ?', notifyName, convIdForDeferred);
                            console.log(`[WhatsApp] Deferred notify name update for conversation ${convIdForDeferred}: ${notifyName}`);
                        }
                    }
                } catch (e) {
                    // ignore
                }
            });

            // Check for duplicate incoming message BEFORE processing
            const incomingWhatsappId = message.key.id;
            const existingIncoming = await db.get('SELECT id FROM messages WHERE whatsapp_id = ?', incomingWhatsappId);
            if (existingIncoming) {
                console.log(`[WhatsApp] Skipping duplicate incoming message with whatsapp_id: ${incomingWhatsappId}`);
                return null;
            }

            // Detect WhatsApp Business catalog order BEFORE the null check
            const orderMsg = message.message?.orderMessage;
            if (orderMsg) {
                const inMsgId = uuidv4();
                const createdAt = message.messageTimestamp
                    ? new Date(Number(message.messageTimestamp) * 1000).toISOString()
                    : new Date().toISOString();

                // Try to fetch full product details from WhatsApp
                let orderPayload = {
                    orderId: orderMsg.orderId,
                    token: orderMsg.token,
                    itemCount: orderMsg.itemCount || 1,
                    totalAmount: orderMsg.totalAmount1000 ? orderMsg.totalAmount1000 / 1000 : null,
                    currency: orderMsg.totalCurrencyCode || 'CFA',
                    message: orderMsg.message || null,
                    products: []
                };
                try {
                    const sock = this.connections.get(toolId);
                    if (sock && orderMsg.orderId && orderMsg.token) {
                        const details = await sock.getOrderDetails(orderMsg.orderId, orderMsg.token);
                        if (details?.products?.length) {
                            orderPayload.products = details.products.map(p => ({
                                name: p.name,
                                quantity: p.quantity || 1,
                                price: p.amount ? p.amount / 1000 : null,
                                currency: p.currency || orderPayload.currency,
                                sku: p.sku || null,
                                imageUrl: p.productImageUrl || null
                            }));
                        }
                        if (details?.priceInfo?.totalAmount) {
                            orderPayload.totalAmount = details.priceInfo.totalAmount / 1000;
                            orderPayload.currency = details.priceInfo.currency || orderPayload.currency;
                        }
                    }
                } catch(e) {
                    console.warn('[WhatsApp] Could not fetch order details:', e.message);
                }

                const totalStr = orderPayload.totalAmount 
                    ? `${orderPayload.totalAmount.toLocaleString('fr-FR')} ${orderPayload.currency}`
                    : 'N/A';
                const summaryText = `[Commande] ${orderPayload.itemCount} article(s) — ${totalStr} (total estimé)`;

                // Build or get conversation
                let conv = conversation || await db.get('SELECT * FROM conversations WHERE agent_id = ? AND contact_jid = ?', agentId, sender);
                if (!conv) {
                    const convId = uuidv4();
                    await db.run(`INSERT INTO conversations (id, agent_id, contact_jid, contact_name, contact_number, push_name, last_message_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                        convId, agentId, sender, contactName, contactNumber, message.pushName || null);
                    conv = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
                }

                // Save order message with JSON payload as content
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, created_at)
                    VALUES (?, ?, 'user', ?, ?, 'order', ?)
                `, inMsgId, conv.id, JSON.stringify(orderPayload), message.key.id, createdAt);

                await db.run(`UPDATE conversations SET last_message_at = ?, status = 'unread', unread_messages_count = COALESCE(unread_messages_count, 0) + 1 WHERE id = ?`,
                    createdAt, conv.id);

                void notifyConversationUpdate(conv.id, {
                    id: inMsgId, role: 'user', content: JSON.stringify(orderPayload),
                    whatsapp_id: message.key.id, message_type: 'order', created_at: createdAt
                }, agent.user_id);

                if (!isNew) {
                    notificationService.notifyNewMessage(agent.user_id, contactName, summaryText);
                }

                console.log(`[WhatsApp] 🛒 Catalog order received from ${contactName}: ${summaryText}`);

                // Auto-create pending order in database
                try {
                    const { orderService } = await import('./orders.js');
                    let items = orderPayload.products.map(p => ({
                        productName: p.name,
                        quantity: p.quantity || 1,
                        unitPrice: p.price || 0,
                        productSku: p.sku || null
                    }));
                    if (items.length === 0) {
                        items = [{
                            productName: orderPayload.message || 'Article du catalogue',
                            quantity: orderPayload.itemCount || 1,
                            unitPrice: orderPayload.totalAmount ? orderPayload.totalAmount / (orderPayload.itemCount || 1) : 0
                        }];
                    }
                    const createdOrder = await orderService.createOrder(agent.user_id, {
                        conversationId: conv.id,
                        customerName: contactName,
                        customerPhone: contactNumber,
                        items,
                        notes: orderPayload.message ? `Message client: ${orderPayload.message}` : 'Commande passée via le catalogue WhatsApp',
                        currency: orderPayload.currency || 'CFA',
                        paymentMethod: 'on_delivery'
                    });
                    console.log(`[WhatsApp] Auto-created pending order ${createdOrder?.id || 'unknown'} for catalog order`);

                    // Send delivery info prompt to the client
                    const deliveryPromptText = `Merci pour votre commande ! 📦\nPour finaliser la livraison de votre commande, merci de nous indiquer :\n📍 Votre ville / commune\n🏘️ Votre quartier précis\n📞 Un numéro de téléphone de contact (si différent)\n\nNous traiterons votre commande dans les plus brefs délais ! 😊`;
                    await this.sendAutomatedMessageToConversationAndSave(toolId, conv.id, deliveryPromptText, { messageType: 'workflow' });
                    console.log(`[WhatsApp] Sent delivery prompt to ${contactName}`);
                } catch (err) {
                    console.error('[WhatsApp] Error auto-creating order or sending delivery prompt:', err);
                }

                return null; // Stop further processing — no AI reply for orders
            }

            // If image message: download and save to uploads for display in conversation
            const inMsgId = uuidv4();
            let messageType = 'text';
            let mediaUrl = null;
            let audioBase64 = null;
            let audioMime = null;
            let audioTranscriptionFailed = false;
            if (message.message?.imageMessage) {
                try {
                    const buffer = await downloadMedia(message, 'buffer', {});
                    const mime = message.message.imageMessage?.mimetype || 'image/jpeg';
                    const ext = mime === 'image/png' ? '.png' : '.jpg';
                    const uploadsDir = join(__dirname, '..', '..', 'uploads', 'messages');
                    if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });
                    const filename = `${inMsgId}${ext}`;
                    writeFileSync(join(uploadsDir, filename), buffer);
                    mediaUrl = filename;
                    messageType = 'image';
                } catch (e) {
                    console.warn('[WhatsApp] Failed to save image for conversation:', e.message);
                }
            } else if (message.message?.videoMessage) {
                try {
                    const buffer = await downloadMedia(message, 'buffer', {});
                    const mime = message.message.videoMessage?.mimetype || 'video/mp4';
                    const ext = mime.includes('webm') ? '.webm' : '.mp4';
                    const uploadsDir = join(__dirname, '..', '..', 'uploads', 'messages');
                    if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });
                    const filename = `${inMsgId}${ext}`;
                    writeFileSync(join(uploadsDir, filename), buffer);
                    mediaUrl = filename;
                    messageType = 'video';
                } catch (e) {
                    console.warn('[WhatsApp] Failed to save video for conversation:', e.message);
                }
            } else if (message.message?.audioMessage) {
                try {
                    const buffer = await downloadMedia(message, 'buffer', {});
                    const mime = message.message.audioMessage?.mimetype || 'audio/ogg';
                    const ext = mime === 'audio/mpeg' ? '.mp3' : '.ogg';
                    
                    if (buffer && buffer.length > 0) {
                        const uploadsDir = join(__dirname, '..', '..', 'uploads', 'messages');
                        if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });
                        
                        const tempOggPath = join(uploadsDir, `${inMsgId}.ogg`);
                        const finalMp3Filename = `${inMsgId}.mp3`;
                        const finalMp3Path = join(uploadsDir, finalMp3Filename);
                        
                        writeFileSync(tempOggPath, buffer);
                        
                        try {
                            // Convert OGG/Opus to MP3 with optimized settings (16kHz, mono, 64k)
                            await execPromise(`ffmpeg -i "${tempOggPath}" -vn -ar 16000 -ac 1 -b:a 64k -codec:a libmp3lame "${finalMp3Path}"`);
                            mediaUrl = finalMp3Filename;
                            messageType = 'audio';
                            audioBase64 = buffer.toString('base64');
                            audioMime = 'audio/mpeg';
                            const stats = existsSync(finalMp3Path) ? { size: (await execPromise(`stat -c%s "${finalMp3Path}"`)).stdout.trim() } : { size: 0 };
                            console.log(`[WhatsApp] Audio converted and saved: ${finalMp3Filename} (${stats.size} bytes)`);
                            
                            // Cleanup temp file synchronously
                            if (existsSync(tempOggPath)) {
                                try { rmSync(tempOggPath); } catch (e) {}
                            }
                        } catch (convErr) {
                            console.error('[WhatsApp] FFmpeg conversion failed, falling back to raw ogg:', convErr.message);
                            mediaUrl = `${inMsgId}.ogg`;
                            messageType = 'audio';
                            audioBase64 = buffer.toString('base64');
                            audioMime = mime;
                        }
                    } else {
                        console.warn('[WhatsApp] Audio download returned empty buffer');
                    }
                } catch (e) {
                    console.error('[WhatsApp] Failed to save audio for conversation:', e);
                }
            }

            // Transcribe audio (Gemini) before saving, so content is searchable and AI can answer
            if (messageType === 'audio' && audioBase64) {
                try {
                    const transcriptResult = await aiService.transcribeAudio(agent, audioBase64, audioMime, agent.user_id);
                    const transcript = transcriptResult?.text?.trim();
                    if (transcript) {
                        messageText = transcript;
                    } else {
                        audioTranscriptionFailed = true;
                    }
                } catch (e) {
                    audioTranscriptionFailed = true;
                    console.warn('[WhatsApp] Audio transcription failed:', e.message);
                }
            }

            return {
                payload: { 
                    content: messageText, 
                    messageType, 
                    whatsapp_id: incomingWhatsappId, 
                    createdAt, 
                    mediaUrl, 
                    replyToJidForSend, 
                    inMsgId,
                    is_status_reply: isStatusReply,
                    quoted_content: quotedContent
                },
                context: { conversation, agent, sender, contactName, contactNumberForConv, replyToJidForSend, isNew },
                audioTranscriptionFailed,
                quotedMsgId,
                messageText,
                skipAI
            };
        } catch (e) {
            return null;
        }
    }

    async handleIncomingMessage(toolId, sock, message, type) {
        try {
            const agent = await this.getAgentByToolId(toolId);
            if (!agent) return;

            // PREVENT DUPLICATE PROCESSING (Memory Lock)
            const whatsappId = message.key?.id;
            if (whatsappId) {
                if (this.processingIncomingIds.has(whatsappId)) {
                    console.log(`[WhatsApp] Skipping message ${whatsappId} (already being processed)`);
                    return;
                }
                this.processingIncomingIds.add(whatsappId);
                // Auto-cleanup after 30 seconds
                setTimeout(() => this.processingIncomingIds.delete(whatsappId), 30000);
            }

            // Plan & Trial check
            const user = await db.get('SELECT * FROM users WHERE id = ?', agent.user_id);
            const { getPlan, getEffectivePlanName } = await import('../config/plans.js');
            const effectivePlanName = await getEffectivePlanName(user?.plan, user);
            const plan = await getPlan(effectivePlanName);

            if (plan.limits.whatsapp_accounts <= 0) {
                console.log(`[WhatsApp] Blocked incoming message for agent ${agent.id}: Plan ${effectivePlanName} does not allow WhatsApp.`);
                return;
            }

            const result = await this.processReceptionOnly(toolId, sock, message, type);
            if (!result) return;

            const { payload, context, quotedMsgId, messageText, skipAI } = result;

            // ==================== REPLY-TO-VALIDATE ORDER LOGIC ====================
            // Check if this is a reply to an order notification message
            if (quotedMsgId) {
                const validationKeywords = ['valider', 'confirmer', 'ok', 'oui'];
                const cleanMsg = (messageText || '').trim().toLowerCase();
                
                if (validationKeywords.includes(cleanMsg)) {
                    // Find if this message ID was an alert for an order
                    const order = await db.get('SELECT id, user_id FROM orders WHERE alert_whatsapp_id = ?', quotedMsgId);
                    if (order) {
                        // Get user settings to verify the sender is the authorized notification_number
                        const owner = await db.get('SELECT notification_number FROM users WHERE id = ?', order.user_id);
                        if (owner?.notification_number) {
                            const senderNumber = jidNormalizedUser(context.sender).split('@')[0];
                            const authorizedNumber = owner.notification_number.replace(/\D/g, '');
                            
                            if (senderNumber === authorizedNumber) {
                                console.log(`[WhatsApp] Order ${order.id} validation triggered by reply from ${senderNumber}`);
                                try {
                                    const { orderService } = await import('./orders.js');
                                    const validationResult = await orderService.validateOrder(order.id, order.user_id, `WhatsApp (${senderNumber})`);
                                    
                                    if (validationResult.success) {
                                        await sock.sendMessage(sender, { text: `✅ Commande #${order.id.substring(0, 8)} validée avec succès !` });
                                    } else {
                                        await sock.sendMessage(sender, { text: `❌ Erreur validation: ${validationResult.error}` });
                                    }
                                } catch (err) {
                                    console.error('[WhatsApp] Order validation error:', err);
                                    await sock.sendMessage(sender, { text: '❌ Une erreur est survenue lors de la validation de la commande.' });
                                }
                                return; // Stop processing further
                            } else {
                                console.log(`[WhatsApp] Reply to order alert from unauthorized number ${senderNumber} (expected ${authorizedNumber})`);
                            }
                        }
                    }
                }
            }
            // ======================================================================

            if (result.audioTranscriptionFailed) {
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, media_url, is_status_reply, quoted_content, created_at)
                    VALUES (?, ?, 'user', ?, ?, ?, ?, ?, ?, ?)
                `, payload.inMsgId, context.conversation.id, payload.content, payload.whatsapp_id, payload.messageType, payload.mediaUrl, payload.is_status_reply, payload.quoted_content, payload.createdAt);
                await db.run(
                    `UPDATE conversations
                     SET last_message_at = ?,
                         status = 'unread',
                         unread_messages_count = COALESCE(unread_messages_count, 0) + 1
                     WHERE id = ?`,
                    payload.createdAt,
                    context.conversation.id
                );
                humanInterventionService.flagConversation(context.conversation.id, context.agent.user_id, 'audio_transcription_failed');
                
                // Notify frontend
                void notifyConversationUpdate(context.conversation.id, {
                    id: payload.inMsgId,
                    role: 'user',
                    content: payload.content,
                    whatsapp_id: payload.whatsapp_id,
                    message_type: payload.messageType,
                    media_url: payload.mediaUrl,
                    is_status_reply: payload.is_status_reply,
                    quoted_content: payload.quoted_content,
                    created_at: payload.createdAt
                }, context.agent.user_id);

                console.log(`[WhatsApp] Audio transcription failed for conversation ${context.conversation.id}, flagged for human`);
                return;
            }
            if (payload.messageType !== 'text') {
                await conversationMessageQueue.flush(toolId, context.conversation.id);
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, media_url, is_status_reply, quoted_content, created_at)
                    VALUES (?, ?, 'user', ?, ?, ?, ?, ?, ?, ?)
                `, payload.inMsgId, context.conversation.id, payload.content, payload.whatsapp_id, payload.messageType, payload.mediaUrl, payload.is_status_reply, payload.quoted_content, payload.createdAt);
                await db.run(
                    `UPDATE conversations
                     SET last_message_at = ?,
                         status = 'unread',
                         unread_messages_count = COALESCE(unread_messages_count, 0) + 1
                     WHERE id = ?`,
                    payload.createdAt,
                    context.conversation.id
                );
                console.log(`[WhatsApp] Message saved: ${context.contactName} -> ${payload.content.substring(0, 30)}...`);
                void notifyConversationUpdate(context.conversation.id, {
                    id: payload.inMsgId,
                    role: 'user',
                    content: payload.content,
                    whatsapp_id: payload.whatsapp_id,
                    message_type: payload.messageType,
                    media_url: payload.mediaUrl,
                    is_status_reply: payload.is_status_reply,
                    quoted_content: payload.quoted_content,
                    created_at: payload.createdAt
                }, context.agent.user_id);

                if (!context.isNew) {
                    const typeLabels = { image: '📷 Image', video: '🎥 Vidéo', audio: '🎵 Audio', document: '📄 Document', location: '📍 Localisation' };
                    const preview = typeLabels[payload.messageType] || `Nouveau message (${payload.messageType})`;
                    notificationService.notifyNewMessage(context.agent.user_id, context.contactName, preview);
                }
                if (!skipAI) {
                    void enqueueWorkflow('new_message', {
                        conversationId: context.conversation.id,
                        messageId: payload.inMsgId,
                        agentId: context.agent.id,
                        userId: context.agent.user_id,
                        contactJid: context.sender,
                        contactName: context.contactName,
                        contactNumber: context.contactNumberForConv,
                        message: payload.content,
                        messageType: payload.messageType
                    }, context.agent.id, context.agent.user_id);
                    this.getProfilePicture(context.agent.id, context.sender).catch(() => {});
                    const normalizedPayload = { tenant_id: context.agent.user_id, conversation_id: context.conversation.id, from: context.sender, message: payload.content, timestamp: Date.now() };
                    await this.runPipelineAndSend(toolId, sock, context, normalizedPayload, { messageType: payload.messageType, rawMessage: message });
                } else {
                    console.log(`[WhatsApp] Skipping AI workflow for non-text message from system number`);
                }
                return;
            }
            // [SAVE INSTANTLY] Save all incoming text messages immediately so they appear instantly on the dashboard
            const inMsgId = payload.inMsgId || uuidv4();
            await db.run(`
                INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, media_url, is_status_reply, quoted_content, created_at)
                VALUES (?, ?, 'user', ?, ?, ?, ?, ?, ?, ?)
            `, inMsgId, context.conversation.id, payload.content, payload.whatsapp_id, payload.messageType, payload.mediaUrl || null, payload.is_status_reply, payload.quoted_content, payload.createdAt);
            await db.run(
                `UPDATE conversations
                 SET last_message_at = ?,
                     status = 'unread',
                     unread_messages_count = COALESCE(unread_messages_count, 0) + 1
                 WHERE id = ?`,
                payload.createdAt,
                context.conversation.id
            );
            
            // Notify frontend immediately (socket.io) for "instant" appearance
            void notifyConversationUpdate(context.conversation.id, {
                id: inMsgId,
                role: 'user',
                content: payload.content,
                whatsapp_id: payload.whatsapp_id,
                message_type: payload.messageType,
                media_url: payload.mediaUrl || null,
                is_status_reply: payload.is_status_reply,
                quoted_content: payload.quoted_content,
                created_at: payload.createdAt
            }, context.agent.user_id);

            // Push notification for existing conversations
            if (!context.isNew) {
                notificationService.notifyNewMessage(context.agent.user_id, context.contactName, payload.content);
            }

            this.getProfilePicture(context.agent.id, context.sender).catch(() => {});

            if (!skipAI) {
                // Trigger workflow: new_message
                void enqueueWorkflow('new_message', {
                    conversationId: context.conversation.id,
                    messageId: inMsgId,
                    agentId: context.agent.id,
                    userId: context.agent.user_id,
                    contactJid: context.sender,
                    contactName: context.contactName,
                    contactNumber: context.contactNumberForConv,
                    message: payload.content,
                    messageType: 'text'
                }, context.agent.id, context.agent.user_id);

                // Workflow trigger for history/analytics is enough here
                // The actual AI response is handled by the queue below
            } else {
                console.log(`[WhatsApp] Skipping AI workflow for message from system number`);
            }

            // If human takeover mode: stop here (no AI reply)
            const conversationFresh = await db.get('SELECT human_takeover FROM conversations WHERE id = ?', context.conversation.id);
            if (conversationFresh?.human_takeover) {
                console.log(`[WhatsApp] Message saved (human takeover): ${context.contactName} -> ${payload.content.substring(0, 30)}...`);
                return;
            }
            
            // Enqueue for AI response (batching/debounce)
            conversationMessageQueue.enqueue(toolId, context.conversation.id, { ...payload, ...context, inMsgId });
        } catch (error) {
            console.error('[WhatsApp] Error handling message:', error);
        }
    }

    /**
     * Run the AI pipeline and send response. Used for single message (after INSERT) and for batch (after batch INSERT).
     * context: { conversation, agent, sender, contactName, contactNumberForConv, replyToJidForSend }
     * opts: { messageType, rawMessage } (rawMessage for image/audio single message)
     */
    async runPipelineAndSend(toolId, sock, context, normalizedPayload, opts = {}) {
        const { conversation, agent, sender, contactName, replyToJidForSend } = context;
        const messageText = normalizedPayload.message;
        const messageType = opts.messageType || 'text';
        const rawMessage = opts.rawMessage || null;
        const userId = agent.user_id;
        const agentId = agent.id;
        const contactNumberForConv = context.contactNumberForConv;

        // Cache profile picture while connection is active (non-blocking)
        this.getProfilePicture(agentId, sender).catch(() => {});

        try {
            // ==================== CHECK MAX MESSAGES PER DAY ====================
            if (agent.max_messages_per_day > 0) {
                const todayStart = new Date();
                todayStart.setHours(0, 0, 0, 0);
                const messagesTodayRow = await db.get(`
                    SELECT COUNT(*) as count FROM messages 
                    WHERE conversation_id = ? AND role = 'assistant' AND created_at >= ?
                `, conversation.id, todayStart.toISOString());
                const messagesTodayCount = messagesTodayRow?.count ?? 0;
                if (messagesTodayCount >= agent.max_messages_per_day) {
                    console.log(`[WhatsApp] Max messages per day (${agent.max_messages_per_day}) reached for ${contactName}`);
                    return;
                }
            }

            // Check if agent is active (messages are still received/saved, but AI won't respond)
            if (!agent.is_active) {
                console.log(`[WhatsApp] Agent ${agent.name} is inactive, message saved but no AI response`);
                return;
            }

            // Check if auto-reply is enabled
            const autoReply = agent.auto_reply !== 0 && agent.auto_reply !== false;
            if (!autoReply) {
                console.log(`[WhatsApp] Auto-reply disabled for agent ${agent.name}, skipping response`);
                return;
            }

            // Check if it's a group: AI should never reply in groups
            if (sender && sender.endsWith('@g.us')) {
                console.log(`[WhatsApp] Group message detected, skipping AI reply for agent ${agent.name}`);
                return;
            }
            
            // Check if conversation is in human takeover mode → no automatic AI reply
            const isHumanTakeover = conversation.human_takeover;
            if (isHumanTakeover) {
                console.log(`[WhatsApp] Conversation ${conversation.id} is in human takeover mode, skipping AI reply`);
                return;
            }

            // ==================== CHECK AVAILABILITY HOURS ====================
            if (agent.availability_enabled) {
                const isAvailable = this.checkAvailability(agent);
                if (!isAvailable) {
                    console.log(`[WhatsApp] Agent ${agent.name} is outside availability hours`);
                    const absenceMessage = agent.absence_message || 'Merci pour votre message ! Nous sommes actuellement indisponibles. Nous vous répondrons dès que possible.';
                    
                    // Send absence message (only once per conversation per day)
                    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
                    const lastAbsenceMsg = await db.get(`
                        SELECT id FROM messages 
                        WHERE conversation_id = ? AND content = ? AND created_at >= ?
                    `, conversation.id, absenceMessage, twelveHoursAgo);
                    
                    if (!lastAbsenceMsg) {
                        await sock.sendMessage(replyToJidForSend, { text: absenceMessage });
                        const outMsgId = uuidv4();
                        await db.run(`
                            INSERT INTO messages (id, conversation_id, role, content, message_type, created_at)
                            VALUES (?, ?, 'assistant', ?, 'absence', ?)
                        `, outMsgId, conversation.id, absenceMessage, new Date().toISOString());
                        
                        // Notify frontend
                        void notifyConversationUpdate(conversation.id, {
                            id: outMsgId, role: 'assistant', content: absenceMessage,
                            message_type: 'absence', created_at: new Date().toISOString()
                        });
                    }
                    return;
                }
            }

            // ==================== CHECK HUMAN TRANSFER KEYWORDS ====================
            if (agent.human_transfer_enabled) {
                const keywords = (agent.human_transfer_keywords || '').toLowerCase().split(',').map(k => k.trim()).filter(k => k);
                const lowerMessage = messageText.toLowerCase();
                
                const shouldTransfer = keywords.some(keyword => {
                    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
                    return regex.test(lowerMessage);
                });
                
                if (shouldTransfer && !conversation.is_transferred) {
                    console.log(`[WhatsApp] Human transfer triggered for ${contactName}`);
                    const transferMessage = agent.human_transfer_message || 'Je vous transfère vers un conseiller. Veuillez patienter.';
                    
                    await sock.sendMessage(replyToJidForSend, { text: transferMessage });
                    
                    // Mark conversation as transferred
                    await db.run('UPDATE conversations SET is_transferred = 1, status = ? WHERE id = ?', 'transferred', conversation.id);
                    
                    const outMsgId = uuidv4();
                    await db.run(`
                        INSERT INTO messages (id, conversation_id, role, content, message_type, created_at)
                        VALUES (?, ?, 'assistant', ?, 'transfer', ?)
                    `, outMsgId, conversation.id, transferMessage, new Date().toISOString());
                    
                    return;
                }
            }
            
            // If conversation is already transferred, don't auto-reply
            if (conversation.is_transferred) {
                console.log(`[WhatsApp] Conversation with ${contactName} is transferred to human, skipping auto-reply`);
                return;
            }

            // ==================== SENTIMENT ANALYSIS (Basic) ====================
            const sentiment = this.analyzeSentiment(messageText);
            if (sentiment !== 'neutral') {
                await db.run('UPDATE conversations SET sentiment = ? WHERE id = ?', sentiment, conversation.id);
            }

            // ==================== SENTIMENT ROUTING (Module 6) ====================
            // ==================== MODULE ENFORCEMENT ====================
            const userRow = await db.get('SELECT plan, voice_responses_enabled FROM users WHERE id = ?', userId);
            const planName = userRow?.plan || 'free';
            const sentimentRoutingEnabled = await hasModule(planName, 'sentiment_routing');

            if (sentimentRoutingEnabled && sentiment === 'frustrated') {
                await db.run('UPDATE conversations SET needs_human = 1 WHERE id = ?', conversation.id);
                const calmingMessage = agent.sentiment_calm_message || 'Nous sommes désolés pour ce désagrément. Un conseiller va vous prendre en charge rapidement.';
                await sock.sendMessage(replyToJidForSend, { text: calmingMessage });
                const outMsgId = uuidv4();
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, message_type, created_at)
                    VALUES (?, ?, 'assistant', ?, 'sentiment_escalation', ?)
                `, outMsgId, conversation.id, calmingMessage, new Date().toISOString());
                console.log(`[WhatsApp] Sentiment routing: frustrated → escalation for ${contactName}`);
                return;
            }

            // Conversation context for AI: last 50 messages (same thread = same conversation_id)
            const historyRows = await db.all(`
                SELECT role, content FROM messages 
                WHERE conversation_id = ?
                ORDER BY created_at DESC
                LIMIT 50
            `, conversation.id);
            const history = Array.isArray(historyRows) ? historyRows.reverse() : [];

            // E-commerce pipeline: catalogue + order rules + order detection only for template === 'ecommerce'
            // E-commerce & Commercial pipelines: selective knowledge injection based on template
            const isEcommerce = agent.template === 'ecommerce';
            const isCommercial = agent.template === 'commercial';

            // Payload for downstream pipeline (same shape as param; uses DB conversation.id)
            const pipelinePayload = {
                tenant_id: agent.user_id,
                conversation_id: conversation.id,
                from: sender,
                message: messageText,
                timestamp: Date.now()
            };
            const pipelineStartMs = Date.now();

            // RAG: retrieve relevant knowledge chunks by semantic similarity (fallback: full load if no index)
            let agentKnowledge = [];
            let globalKnowledge = [];
            const retrieved = await retrieveRelevantChunks(agentId, messageText, 10);
            if (retrieved.length > 0) {
                agentKnowledge = retrieved;
                globalKnowledge = [];
            } else {
                agentKnowledge = await db.all('SELECT title, content FROM knowledge_base WHERE agent_id = ?', agentId);
                globalKnowledge = agentId
                    ? await db.all(`
                        SELECT gk.title, gk.content 
                        FROM global_knowledge gk
                        INNER JOIN agent_global_knowledge agk ON gk.id = agk.global_knowledge_id
                        WHERE agk.agent_id = ?
                    `, agentId)
                    : [];
            }

            // E-commerce only: inject catalogue + order rules. Other agents are generic (support, FAQ, RDV, etc.)
            const products = isEcommerce && userId
                ? await db.all('SELECT id, name, sku, price, stock, category, description, image_url FROM products WHERE user_id = ? AND is_active = 1', userId)
                : [];
            // Load all product_images for these products (so the AI can offer every image)
            let imagesByProductId = {};
            if (products.length > 0) {
                const productIds = products.map(p => p.id);
                const placeholders = productIds.map(() => '?').join(',');
                const extraImages = await db.all(`SELECT product_id, url FROM product_images WHERE product_id IN (${placeholders}) ORDER BY product_id, position ASC`, ...productIds);
                for (const row of extraImages) {
                    if (!imagesByProductId[row.product_id]) imagesByProductId[row.product_id] = [];
                    imagesByProductId[row.product_id].push(row.url);
                }
            }
            const productKnowledge = isEcommerce
                ? (products.length > 0
                    ? [{
                        title: '📦 CATALOGUE PRODUITS',
                        content: products.map(p => {
                            const allUrls = [...(p.image_url ? [p.image_url] : []), ...(imagesByProductId[p.id] || [])];
                            const uniqueUrls = [...new Set(allUrls)];
                            const imageLine = uniqueUrls.length > 0
                                ? (uniqueUrls.length === 1 ? `\n  Image: ${uniqueUrls[0]}` : `\n  Images: ${uniqueUrls.join(', ')}`)
                                : '';
                            return `- ${p.name}${p.sku ? ` (${p.sku})` : ''}: ${p.price} FCFA${p.stock === 0 ? ' ⛔ RUPTURE DE STOCK' : p.stock <= 5 ? ` ⚠️ STOCK LIMITÉ (${p.stock} unités)` : ` ✅ En stock (${p.stock})`}${p.category ? ` | ${p.category}` : ''}${p.description ? `\n  ${p.description}` : ''}${imageLine}`;
                        }).join('\n')
                    }, {
                        title: '⚠️ RÈGLES DE GESTION DES COMMANDES',
                        content: `IMPORTANT - Règles à suivre STRICTEMENT:

1. RUPTURE DE STOCK (⛔):
   - Si un client demande un produit en RUPTURE, dis-lui poliment que le produit n'est pas disponible
   - Propose des alternatives si possible
   - Dis: "Je vais transmettre votre demande à notre équipe pour vous tenir informé dès le retour en stock"

2. STOCK LIMITÉ (⚠️):
   - Si le client demande PLUS que le stock disponible, informe-le de la quantité maximale
   - Dis: "Nous avons actuellement X unités disponibles. Souhaitez-vous commander cette quantité?"

3. COMMANDE VALIDÉE:
   - Quand le client confirme une commande, résume: produit(s), quantité(s), prix total
   - Demande confirmation avant de finaliser

4. BESOIN D'INTERVENTION HUMAINE:
   - Stock insuffisant pour la demande
   - Demande de prix spécial ou négociation
   - Réclamation ou problème
   - Question hors de ta connaissance
   - Dans ces cas, dis: "Je transfère votre demande à un conseiller qui vous répondra rapidement"

5. INFORMATIONS DE LIVRAISON (adresse, téléphone):
   - Quand tu as demandé au client sa commune/ville, quartier et numéro de téléphone pour finaliser une commande, accepte les réponses partielles ou sur plusieurs messages.
   - Un message contenant UNIQUEMENT un numéro de téléphone (ex: 0758519080, 07 58 51 90 80) est VALIDE si tu attends le téléphone: considère-le comme le numéro de livraison et confirme la commande ou demande l'adresse si elle manque encore.
   - Un message contenant UNIQUEMENT une adresse ou un lieu (ex: Bingerville, Santai) est VALIDE si tu attends l'adresse: enregistre-la et demande le numéro si tu ne l'as pas encore.
   - Ne dis jamais "Je ne peux pas traiter un numéro de téléphone seul" (ou équivalent) lorsque tu viens de demander ce numéro pour finaliser une commande.

6. ENVOI DE PHOTOS PRODUIT:
   - Si le client demande les photos, images ou visuels d'un produit qui a des images dans le catalogue:
     * Les URLs qui contiennent "/api/products/image/" sont des photos hébergées: le système les enverra comme vraies photos au client. Tu NE DOIS JAMAIS écrire ces URLs dans ton message.
     * OBLIGATOIRE: mets en toute première ligne UNIQUEMENT: [ENVOYER_IMAGES:path1,path2,...] en utilisant les chemins courts du catalogue (ex: /api/products/image/abc.png). Une seule URL par produit si besoin, séparées par des virgules. À la ligne suivante, ton message texte (ex: Voici l'image du produit.).
     * N'utilise JAMAIS d'URL complète (http://...) dans le tag: utilise uniquement le chemin court comme dans le catalogue (ex: /api/products/image/xyz.jpg).
     * Si le produit n'a que des URLs externes (sites web, pas /api/products/image/), tu peux alors les envoyer en format cliquable dans ton message.
   - Ne jamais coller les URLs /api/products/image/ dans le texte: le client doit recevoir les photos, pas les liens.`
                    }]
                    : [{
                        title: '📦 CATALOGUE PRODUITS',
                        content: "Le catalogue produits est actuellement vide. Tu ne dois proposer aucun prix ni aucun produit. Si le client demande un produit, un prix ou une disponibilité, indique que le catalogue est vide ou que ce produit n'est pas dans le catalogue actuel et propose de le mettre en relation avec un conseiller si besoin."
                    }])
                : [];

            // Commercial only: inject services catalogue
            const services = isCommercial && userId
                ? await db.all('SELECT id, name, description, price, duration, category, image_url FROM services WHERE user_id = ? AND is_active = 1', userId)
                : [];
            
            const serviceKnowledge = isCommercial
                ? (services.length > 0
                    ? [{
                        title: '💼 CATALOGUE DES SERVICES',
                        content: services.map(s => {
                            return `- ${s.name}: ${s.price} FCFA${s.duration ? ` (${s.duration})` : ''}${s.category ? ` | ${s.category}` : ''}${s.description ? `\n  ${s.description}` : ''}${s.image_url ? `\n  Image: ${s.image_url}` : ''}`;
                        }).join('\n')
                    }]
                    : [{
                        title: '💼 CATALOGUE DES SERVICES',
                        content: "Le catalogue des services est actuellement vide. Tu ne peux proposer aucune prestation pour le moment."
                    }])
                : [];

            // Combine all knowledge bases
            const knowledge = [...globalKnowledge, ...agentKnowledge, ...productKnowledge, ...serviceKnowledge];

            console.log(`[WhatsApp] Knowledge: ${globalKnowledge.length} global + ${agentKnowledge.length} agent + ${isEcommerce ? products.length : 0} products + ${isCommercial ? services.length : 0} services = ${knowledge.length} items`);

            // ============================================
            // PRE-ANALYSIS: Analyze message BEFORE AI response
            // This provides enriched context for better responses
            // ============================================
            const baseAnalysis = messageAnalyzer.analyzeBase(pipelinePayload, conversation);
            let templateAnalysis = {};
            if (isEcommerce) {
                templateAnalysis = await messageAnalyzer.analyzeEcommerce(pipelinePayload, conversation);
            } else if (agent.template === 'support') {
                templateAnalysis = supportAnalyzer.analyze(pipelinePayload);
            } else if (agent.template === 'faq') {
                templateAnalysis = faqAnalyzer.analyze(pipelinePayload);
            } else if (agent.template === 'appointment') {
                templateAnalysis = appointmentAnalyzer.analyze(pipelinePayload);
            }

            const messageAnalysis = { ...baseAnalysis, ...templateAnalysis };
            
            // Force language to French if Dioula is detected but module or setting is disabled
            const voiceModuleEnabled = await hasModuleForUser(userRow, 'voice_responses');
            if (messageAnalysis.language === 'dioula' && (!voiceModuleEnabled || !agent.dioula_enabled)) {
                messageAnalysis.language = 'fr';
            }

            if (sentimentRoutingEnabled && sentiment === 'hesitant') {
                messageAnalysis.sentiment_hint = 'suggest_offer_or_faq';
            }

            // P2.2 — Order status: inject real order status into context when intent is order_status
            if (isEcommerce && messageAnalysis.intent?.primary === 'order_status') {
                const lastOrder = await db.get(
                    `SELECT status, total_amount, currency FROM orders WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1`,
                    conversation.id
                );
                if (lastOrder) {
                    messageAnalysis.lastOrderStatus = lastOrder.status;
                    messageAnalysis.lastOrderTotal = lastOrder.total_amount;
                    messageAnalysis.lastOrderCurrency = lastOrder.currency;
                }
            }

            // P2.1 — Extract product options and attach to messageAnalysis
            if (isEcommerce) {
                messageAnalysis.productOptions = orderDetector.extractProductOptions(messageText);
            }
            console.log(`[WhatsApp] Pre-analysis: Intent=${messageAnalysis.intent_hint ?? messageAnalysis.intent?.primary}, risk=${messageAnalysis.risk_level ?? 'n/a'}, ignore=${messageAnalysis.ignore}, escalate=${messageAnalysis.escalate}`);
            if (isEcommerce && messageAnalysis.products?.stockIssues?.length > 0) {
                console.log(`[WhatsApp] ⚠️ Stock issues detected: ${messageAnalysis.products.stockIssues.map(i => i.issue).join(', ')}`);
                if (userId) {
                    for (const issue of messageAnalysis.products.stockIssues) {
                        const isOut = issue.issue === 'out_of_stock';
                        const isInsufficient = issue.issue === 'insufficient_stock';
                        const isLow = issue.issue === 'low_stock';
                        if (!isOut && !isInsufficient && !isLow) continue;

                        const title = isOut
                            ? 'Rupture de stock'
                            : isInsufficient
                                ? 'Stock insuffisant'
                                : 'Stock faible';
                        const details = issue.message || `${issue.product} - stock à vérifier`;
                        notificationService.create(userId, {
                            type: isOut ? 'error' : 'warning',
                            title,
                            message: details,
                            link: '/dashboard/products',
                            metadata: {
                                productName: issue.product,
                                issue: issue.issue,
                                available: issue.available ?? null,
                                requested: issue.requested ?? null,
                                conversationId: conversation?.id || null
                            }
                        });
                    }
                }
            }


            // POST-PROCESSING: Order detection (Move before AI to provide context)
            let detectedOrder = null;
            const shouldDetectOrder = isEcommerce && (
                messageAnalysis.isLikelyOrder ||
                messageAnalysis.intent?.primary === 'order' ||
                messageAnalysis.intent?.primary === 'delivery_info' ||
                messageAnalysis.intent?.primary === 'cancellation'
            );

            if (shouldDetectOrder) {
                try {
                    const knowledgeBase = await retrieveRelevantChunks(messageText, agent.id, 10);
                    detectedOrder = await orderDetector.analyzeMessage(messageText, userId, conversation, knowledgeBase);

                    if (detectedOrder?.orderCancelled) {
                        // P1.4 — Order cancelled by client
                        messageAnalysis.orderCancelled = true;
                        console.log(`[WhatsApp] Order ${detectedOrder.orderId} cancelled from conversation`);
                    } else if (detectedOrder?.orderPostponed) {
                        // P1.5 — Order postponed by client
                        messageAnalysis.orderPostponed = true;
                        console.log(`[WhatsApp] Order ${detectedOrder.orderId} postponed from conversation`);
                    } else if (detectedOrder) {
                        // Enrich messageAnalysis for the AI
                        messageAnalysis.orderCreated = true;
                        messageAnalysis.orderId = detectedOrder.id;
                        console.log(`[WhatsApp] Order ${detectedOrder.id} detected before AI call`);
                    } else if (messageAnalysis.intent?.primary === 'order' && isEcommerce) {
                        // AI thinks it's an order but detector didn't create it
                        adminAnomaliesService.log(
                            'automation_discrepancy',
                            'medium',
                            'Discordance d\'automatisation (Commande)',
                            `L'IA a détecté une intention d'achat, mais aucune commande n'a été créée automatiquement.`,
                            { userId, agentId: agent.id, metadata: { messageText, intent: messageAnalysis.intent } }
                        );
                    }
                } catch (err) {
                    console.error('[WhatsApp] Order detection error (early):', err.message);
                }
            }

            const skipLlm = messageAnalysis.ignore === true || messageAnalysis.escalate === true;
            const intentHint = messageAnalysis.intent_hint ?? messageAnalysis.intent?.primary;
            const hasProductsMentioned = messageAnalysis.products?.matchedProducts?.length > 0;

            // ── Short/emoji message: ultra-fast static reply without LLM ──────
            if (!skipLlm && !hasProductsMentioned && !messageAnalysis.isLikelyOrder) {
                const trimmedMsg = messageText.trim();
                // Only apply for very short messages (≤ 30 chars)
                if (trimmedMsg.length <= 30) {
                    const matchedPattern = shortMessagePatterns.find(p => p.pattern.test(trimmedMsg));
                    if (matchedPattern) {
                        const shortText = pickResponse(matchedPattern.responses);
                        console.log(`[WhatsApp] Short message matched pattern → static reply: "${shortText}"`);
                        messageAiLogService.logMessageAi({
                            conversation_id: conversation.id,
                            tenant_id: userId,
                            direction: 'in',
                            payload: pipelinePayload,
                            prompt_version: null,
                            llm_output_summary: `Short message static: ${shortText}`,
                            auto_qa_result: null,
                            decision: 'short_message_static',
                            decision_reason: null,
                            response_time_ms: Date.now() - pipelineStartMs
                        });
                        // Small natural delay (300–800ms)
                        const shortDelay = 300 + Math.random() * 500;
                        await sock.sendPresenceUpdate('composing', replyToJidForSend);
                        await new Promise(r => setTimeout(r, shortDelay));
                        await sock.sendPresenceUpdate('paused', replyToJidForSend);
                        const sendResult = await sock.sendMessage(replyToJidForSend, { text: shortText });
                        const outMsgId = uuidv4();
                        await db.run(`
                            INSERT INTO messages (id, conversation_id, role, content, tokens_used, whatsapp_id, sender_type, created_at)
                            VALUES (?, ?, 'assistant', ?, 0, ?, 'ai', ?)
                        `, outMsgId, conversation.id, shortText, sendResult?.key?.id, new Date().toISOString());
                        void notifyConversationUpdate(conversation.id, {
                            id: outMsgId, role: 'assistant', content: shortText,
                            whatsapp_id: sendResult?.key?.id, created_at: new Date().toISOString()
                        });
                        return;
                    }
                }
            }

            const canUseStaticResponse = !skipLlm 
                && intentHint 
                && staticResponses[intentHint]
                && !hasProductsMentioned
                && !messageAnalysis.isLikelyOrder;

            if (canUseStaticResponse) {
                const staticText = pickResponse(staticResponses[intentHint]);
                messageAiLogService.logMessageAi({
                    conversation_id: conversation.id,
                    tenant_id: userId,
                    direction: 'in',
                    payload: pipelinePayload,
                    prompt_version: null,
                    llm_output_summary: `Static response for ${intentHint}`,
                    auto_qa_result: null,
                    decision: 'static_response',
                    decision_reason: null,
                    response_time_ms: Date.now() - pipelineStartMs
                });
                // Adaptive delay for static responses too
                const staticTypingDelay = Math.min(Math.max(staticText.length * 40, 300), 3000);
                await sock.sendPresenceUpdate('composing', replyToJidForSend);
                await new Promise(resolve => setTimeout(resolve, staticTypingDelay));
                await sock.sendPresenceUpdate('paused', replyToJidForSend);
                const sendResult = await sock.sendMessage(replyToJidForSend, { text: staticText });
                const whatsappMsgId = sendResult?.key?.id;
                const outMsgId = uuidv4();
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, tokens_used, whatsapp_id, sender_type, created_at)
                    VALUES (?, ?, 'assistant', ?, 0, ?, 'ai', ?)
                `, outMsgId, conversation.id, staticText, whatsappMsgId, new Date().toISOString());

                // Notify frontend
                void notifyConversationUpdate(conversation.id, {
                    id: outMsgId, role: 'assistant', content: staticText,
                    whatsapp_id: whatsappMsgId, message_type: 'text', created_at: new Date().toISOString()
                });

                console.log(`[WhatsApp] Sent static response for intent "${intentHint}" to ${contactName}`);
                return;
            }

            let aiResponse = null;
            if (!skipLlm) {
                const hasImage = rawMessage?.message?.imageMessage;
                if (hasImage && rawMessage) {
                    try {
                        const buffer = await downloadMedia(rawMessage, 'buffer', {});
                        const imageBase64 = buffer.toString('base64');
                        const mimeType = rawMessage.message?.imageMessage?.mimetype || 'image/jpeg';
                        const caption = messageText === '[Image]' ? null : messageText;
                        const userMediaModel = userId ? (await db.get('SELECT media_model FROM users WHERE id = ?', userId))?.media_model : null;
                        const platformDefault = (await db.get('SELECT value FROM platform_settings WHERE key = ?', 'default_media_model'))?.value;
                        const effectiveAgent = { ...agent, media_model: agent.media_model || userMediaModel || platformDefault || agent.model };
                        console.log(`[WhatsApp] Image reçue, analyse vision (caption: ${caption ? 'oui' : 'non'}, model: ${effectiveAgent.media_model || effectiveAgent.model})`);
                        aiResponse = await aiService.generateResponseFromImage(effectiveAgent, history, imageBase64, mimeType, caption, knowledge, userId);
                    } catch (imgErr) {
                        console.warn('[WhatsApp] Téléchargement/vision image échoué, fallback texte:', imgErr.message);
                        aiResponse = await aiService.generateResponse(agent, history, pipelinePayload.message, knowledge, messageAnalysis, userId);
                    }
                } else {
                    aiResponse = await aiService.generateResponse(agent, history, pipelinePayload.message, knowledge, messageAnalysis, userId);
                }
                if (aiResponse?.credit_warning) {
                    console.log(`[WhatsApp] Credit warning for user ${userId}: ${aiResponse.credit_warning}`);
                }
            }

            // When AI returns the generic escalation fallback but the user was greeting/inquiry with a product mentioned, send a helpful reply instead of escalating
            const aiEscalationFallback = 'Merci pour votre message. Un conseiller vous répondra si nécessaire.';
            if (aiResponse?.content === aiEscalationFallback && hasProductsMentioned && intentHint && ['greeting', 'inquiry'].includes(intentHint)) {
                const productNames = (messageAnalysis.products?.matchedProducts || []).map(p => p.name).slice(0, 2).join(', ');
                const friendlyReply = productNames
                    ? `Bonjour ! Je consulte le prix et la disponibilité pour ${productNames}. Un instant.`
                    : "Bonjour ! Je consulte notre catalogue pour vous. Quel produit vous intéresse ?";
                aiResponse = {
                    ...aiResponse,
                    content: friendlyReply,
                    need_human: false
                };
            }

            // Override AI response if it failed (fallback) BUT we just successfully created an order
            if (detectedOrder && aiResponse?.provider === 'fallback') {
                const amountText = detectedOrder.total_amount ? ` pour un total de ${detectedOrder.total_amount} FCFA` : '';
                const orderFallback = `Excellente nouvelle ! Votre commande est bien enregistrée${amountText}. Notre équipe va la préparer. Avez-vous besoin d'autre chose ?`;
                
                aiResponse = {
                    ...aiResponse,
                    content: orderFallback,
                    need_human: false
                };
                console.log(`[WhatsApp] AI failed but order was detected. Used order confirmation fallback for order ${detectedOrder.id}`);
            }

            const llmOutput = aiResponse
                ? { content: aiResponse.content, need_human: messageAnalysis.needsHuman?.needed === true || aiResponse.need_human === true }
                : null;

            // Decision Engine: send, escalate, or fallback (single place for all logic)
            const preProcessing = {
                ignore: messageAnalysis.ignore === true,
                escalate: messageAnalysis.escalate === true,
                needsHuman: messageAnalysis.needsHuman?.needed === true,
                intent_hint: messageAnalysis.intent_hint ?? messageAnalysis.intent?.primary
            };
            let autoQaResult = null;
            if (aiResponse?.content && autoQaService.isAutoQaEnabled(userId)) {
                autoQaResult = await autoQaService.runAutoQa(aiResponse.content, { userMessage: messageText });
            }
            // Handle Google Calendar booking if requested by AI
            if (aiResponse?.booking && userId) {
                try {
                    // 1. Priorité à l'outil calendrier spécifique de l'agent
                    let calendarToolId = agent.calendar_tool_id;
                    
                    // 2. Fallback sur le premier outil Google Calendar connecté de l'utilisateur
                    if (!calendarToolId) {
                        const globalCalendarTool = await db.get(
                            "SELECT id FROM tools WHERE user_id = ? AND type = 'google_calendar' AND status = 'connected' LIMIT 1",
                            userId
                        );
                        calendarToolId = globalCalendarTool?.id;
                    }

                    if (calendarToolId) {
                        // Vérifier si l'outil est bien connecté (surtout pour l'outil spécifique)
                        const tool = await db.get("SELECT status FROM tools WHERE id = ?", calendarToolId);
                        if (tool?.status !== 'connected') {
                            console.warn(`[WhatsApp] Calendar tool ${calendarToolId} is not connected. Status: ${tool?.status}`);
                        } else {
                            console.log(`[WhatsApp] Booking requested: ${JSON.stringify(aiResponse.booking)} using tool ${calendarToolId}`);
                            const event = await googleCalendarService.createEvent(calendarToolId, {
                                summary: aiResponse.booking.summary,
                                startTime: aiResponse.booking.startTime,
                                endTime: aiResponse.booking.endTime,
                                description: `Rdv avec ${contactName} (${sender.split('@')[0]}) via WhatsApp`
                            });
                            console.log(`[WhatsApp] Calendrier mis à jour: ${event.htmlLink}`);
                            aiResponse.calendar_event_id = event.id;
                        }
                    } else {
                        console.warn(`[WhatsApp] Booking requested but no Google Calendar tool connected for user ${userId}`);
                    }
                } catch (bookingErr) {
                    console.error('[WhatsApp] Erreur lors de la création de l\'événement Calendar:', bookingErr.message);
                }
            }

            const decision = decisionEngine.decide(preProcessing, llmOutput, autoQaResult);

            messageAiLogService.logMessageAi({
                conversation_id: conversation.id,
                tenant_id: userId,
                direction: 'in',
                payload: pipelinePayload,
                prompt_version: aiResponse?.prompt_version ?? null,
                llm_output_summary: aiResponse?.content ?? null,
                auto_qa_result: autoQaResult,
                decision: decision.action,
                decision_reason: decision.reason ?? null,
                response_time_ms: Date.now() - pipelineStartMs
            });

            // Multi-bubble Splitting Logic (Humanization)
            const splitIntoBubbles = (text) => {
                if (!text || typeof text !== 'string') return [];
                // Split by double newlines (paragraphs)
                // Filter out empty strings and trim whitespace
                const paragraphs = text.split(/\n\n+/).map(p => p.trim()).filter(p => p.length > 0);
                
                // If we only have one paragraph but it's very long (> 280 chars), split by sentences if possible
                if (paragraphs.length === 1 && paragraphs[0].length > 280) {
                    const sentences = paragraphs[0].match(/[^.!?]+[.!?]+(?:\s|$)/g);
                    if (sentences && sentences.length > 1) {
                        // Group sentences into chunks of ~200 chars
                        const chunks = [];
                        let current = '';
                        for (const s of sentences) {
                            if (current.length + s.length > 250 && current.length > 0) {
                                chunks.push(current.trim());
                                current = s;
                            } else {
                                current += s;
                            }
                        }
                        if (current) chunks.push(current.trim());
                        return chunks;
                    }
                }
                return paragraphs.length > 0 ? paragraphs : [text];
            };

            const bubbles = aiResponse?.content ? splitIntoBubbles(aiResponse.content) : [aiResponse?.content];

            if (decision.action === 'send') {
                // #region agent log
                debugIngest({
                    location: 'whatsapp.js:beforeSend',
                    message: 'before sendMessage',
                    data: {
                        replyToJid: replyToJidForSend,
                        sender,
                        rawSender: rawMessage?.key?.remoteJid,
                        fromLid: !!(rawMessage?.key?.remoteJid && String(rawMessage.key.remoteJid).endsWith('@lid'))
                    },
                    timestamp: Date.now(),
                    sessionId: 'debug-session',
                    runId: 'post-fix',
                    hypothesisId: 'H1'
                });
                // #endregion
                // Multi-bubble sending loop
                let totalTokensUsed = aiResponse.tokens || 0;

                for (let i = 0; i < bubbles.length; i++) {
                    const bubble = bubbles[i];
                    let currentSendResult;
                    let currentSentAsVoice = false;
                    let currentSentProductImageUrls = [];
                    let textToSend = bubble;
                    let contentToSave = bubble;
                    let detectedImageUrl = null;
                    let effectiveMessageType = null;

                    // 1) Logic for Voice (only for this bubble)
                    const voiceModuleEnabled = await hasModuleForUser(userRow, 'voice_responses');
                    if (messageType === 'audio' && voiceModuleEnabled && agent.voice_responses_enabled && ttsService.isAvailable()) {
                        const audioBuffer = await ttsService.generate(bubble, { lang: messageAnalysis?.language || 'fr' });
                        if (audioBuffer && audioBuffer.length > 0) {
                            try {
                                currentSendResult = await sock.sendMessage(replyToJidForSend, { audio: audioBuffer, mimetype: 'audio/mpeg' });
                                currentSentAsVoice = true;
                            } catch (e) {
                                console.warn('[WhatsApp] TTS audio send failed:', e?.message);
                            }
                        }
                    }

                    // 2) Logic for text/images
                    if (!currentSendResult) {
                        try {

                            // --- ENHANCED IMAGE DETECTION ---
                            // 1. Check for explicit [ENVOYER_IMAGES:...] tag anywhere in the bubble
                            const tagRegex = /\[ENVOYER_IMAGES:(.+?)\]/g;
                            let match;
                            let foundUrls = [];
                            
                            while ((match = tagRegex.exec(bubble)) !== null) {
                                const urls = match[1].split(/[,\s]+/).map(u => u.trim()).filter(u => u.startsWith('/api/products/image/'));
                                foundUrls.push(...urls);
                            }

                            // 2. Safety Net: Auto-detect raw /api/products/image/... paths if no tags were used or if AI was "lazy"
                            const pathRegex = /\/api\/products\/image\/[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp|gif)/g;
                            const rawPaths = bubble.match(pathRegex);
                            if (rawPaths) {
                                foundUrls.push(...rawPaths);
                            }

                            // Remove duplicates
                            const uniqueUrls = [...new Set(foundUrls)];
                            if (uniqueUrls.length > 0) {
                                detectedImageUrl = uniqueUrls[0];
                                effectiveMessageType = 'image';
                            }

                            if (uniqueUrls.length > 0) {
                                console.log(`[WhatsApp] Detected ${uniqueUrls.length} images to send for bubble`);
                                // Pre-register image IDs in sentByAiIds BEFORE sending to prevent race condition
                                // (Baileys fires the outgoing event before our Set is populated)
                                for (let j = 0; j < uniqueUrls.length; j++) {
                                    if (j > 0) await new Promise((r) => setTimeout(r, 400));
                                    // Register a placeholder so any immediate echo is ignored
                                    const sent = await this.sendOneProductImage(toolId, replyToJidForSend, uniqueUrls[j]);
                                    if (sent?.key?.id) {
                                        this.sentByAiIds.add(sent.key.id);
                                        setTimeout(() => this.sentByAiIds.delete(sent.key.id), 60000);
                                    }
                                    if (sent) currentSentProductImageUrls.push(sent);
                                }
                                
                                // Clean up the text: remove tags and raw paths to avoid showing technical URLs to the user
                                textToSend = bubble.replace(tagRegex, '').replace(pathRegex, '').replace(/\s\s+/g, ' ').trim();
                                // If the resulting text is just ":" or something small, might want to clean it more
                                if (textToSend === ':' || textToSend === ':-' || textToSend === '-') textToSend = '';
                                
                                contentToSave = currentSentProductImageUrls.length > 0 ? (textToSend || '📷 Photos envoyées.') : bubble;
                            }

                            // Only send text if there's actual meaningful text content
                            if (textToSend && textToSend.trim().length > 0) {
                                currentSendResult = await sock.sendMessage(replyToJidForSend, { text: textToSend.trim() });
                                if (currentSendResult?.key?.id) {
                                    this.sentByAiIds.add(currentSendResult.key.id);
                                    setTimeout(() => this.sentByAiIds.delete(currentSendResult.key.id), 60000);
                                }
                            } else if (currentSentProductImageUrls.length > 0) {
                                // Images were sent, use the first image result as the reference
                                currentSendResult = currentSentProductImageUrls[0] || { key: { id: 'imgs-' + uuidv4().slice(0,8) } };
                            }
                        } catch (sendErr) {
                            console.error('[WhatsApp] Send bubble error:', sendErr.message);
                        }
                    }

                    // 3) Record each bubble
                    const whatsappMsgId = currentSendResult?.key?.id;
                    const outMsgId = uuidv4();
                    
                    if (currentSentAsVoice) {
                        effectiveMessageType = 'audio';
                    }

                    await db.run(`
                        INSERT INTO messages (id, conversation_id, role, content, tokens_used, whatsapp_id, sender_type, message_type, media_url, created_at)
                        VALUES (?, ?, 'assistant', ?, ?, ?, 'ai', ?, ?, ?)
                    `, 
                        outMsgId, 
                        conversation.id, 
                        (textToSend?.trim() || contentToSave?.trim() || '📷').substring(0, 4000),
                        i === 0 ? totalTokensUsed : 0, 
                        whatsappMsgId, 
                        effectiveMessageType,
                        detectedImageUrl,
                        new Date().toISOString()
                    );
                    
                    void notifyConversationUpdate(conversation.id, {
                        id: outMsgId, 
                        role: 'assistant', 
                        content: textToSend || contentToSave,
                        whatsapp_id: whatsappMsgId, 
                        message_type: effectiveMessageType,
                        media_url: detectedImageUrl,
                        created_at: new Date().toISOString()
                    });

                    // Pause between bubbles if not the last one
                    if (i < bubbles.length - 1) {
                        const nextBubble = bubbles[i+1];
                        const delay = Math.min(Math.max((nextBubble?.length || 0) * 25, 800), 4000);
                        await sock.sendPresenceUpdate('composing', replyToJidForSend);
                        await new Promise(r => setTimeout(r, delay));
                        await sock.sendPresenceUpdate('paused', replyToJidForSend);
                    }
                }

                if (aiResponse.credits_deducted !== undefined) {
                    // Credits are deducted automatically by sock.sendMessage wrapper
                }
                console.log(`[WhatsApp] Replied with ${bubbles.length} bubble(s) to ${contactName}`);
            } else if (decision.reason === 'pre_processing_ignore') {
                console.log(`[WhatsApp] Ignored short/empty message, no reply sent`);
            } else {
                // escalate or fallback: flag and optionally send fallback
                humanInterventionService.flagConversation(
                    conversation.id,
                    userId,
                    decision.reason || (messageAnalysis.needsHuman?.reasons?.join(', ')) || 'escalation'
                );
                // Switch conversation to human takeover so the AI won't reply to subsequent messages until a human takes over or disables the mode
                await db.run('UPDATE conversations SET human_takeover = 1 WHERE id = ?', conversation.id);
                console.log(`[WhatsApp] Conversation ${conversation.id} set to human takeover (AI requested human)`);
                
                const aiEscalationFallback = 'Merci pour votre message. Un conseiller vous répondra si nécessaire.';
                const aiContent = (aiResponse?.content && aiResponse.content !== aiEscalationFallback) ? aiResponse.content : null;
                const fallbackText = aiContent || agent.absence_message || 'Un conseiller vous répondra sous peu.';
                
                // Capture result and register in sentByAiIds to prevent spurious human-takeover echo
                const fallbackResult = await sock.sendMessage(replyToJidForSend, { text: fallbackText });
                if (fallbackResult?.key?.id) {
                    this.sentByAiIds.add(fallbackResult.key.id);
                    setTimeout(() => this.sentByAiIds.delete(fallbackResult.key.id), 60000);
                }
                const outMsgId = uuidv4();
                await db.run(`
                    INSERT INTO messages (id, conversation_id, role, content, message_type, sender_type, created_at)
                    VALUES (?, ?, 'assistant', ?, 'fallback', 'ai', ?)
                `, outMsgId, conversation.id, fallbackText, new Date().toISOString());

                // Notify frontend
                void notifyConversationUpdate(conversation.id, {
                    id: outMsgId, role: 'assistant', content: fallbackText,
                    message_type: 'fallback', created_at: new Date().toISOString()
                });

                console.log(`[WhatsApp] Escalated conversation ${conversation.id} (${decision.reason}), sent fallback to ${contactName}`);
            }

            if (!detectedOrder) {
                // Mechanism 1: Discrepancy Alert
                if (messageAnalysis.isLikelyOrder) {
                    await adminAnomaliesService.log(
                        'UNUSUAL_ACTIVITY',
                        'MEDIUM',
                        'Commande non capturée (Produit manquant)',
                        `L'IA a détecté une commande pour ${contactName} mais le produit n'est pas dans le catalogue structuré.`,
                        { userId, agentId, metadata: { conversation_id: conversation.id, message: messageText } }
                    );
                    console.log(`[WhatsApp] ALERTE: Commande potentielle détectée sans produit structuré dans la conv ${conversation.id}`);
                }

                this.analyzeForLead(conversation, agentId, userId).catch(err => {
                    console.error('[WhatsApp] Lead analysis error:', err.message);
                });
            }


            if (decision.action === 'send' && aiResponse?.content) {
                const noInterventionCheck = ['greeting', 'order', 'inquiry'].includes(intentHint);
                if (!noInterventionCheck) {
                    await this.checkHumanIntervention(messageText, aiResponse.content, conversation, userId);
                }
            }

        } catch (error) {
            console.error('[WhatsApp] Error handling message:', error);
        } finally {
            (async () => {
                try {
                    const u = await db.get('SELECT * FROM users WHERE id = ?', userId);
                    if (u && await hasModuleForUser(u, 'conversion_score')) {
                        await updateConversionScore(conversation.id);
                    }
                } catch (e) {
                    console.warn('[WhatsApp] updateConversionScore error', e?.message);
                }
            })();
        }
    }
    
    /**
     * Send a single product image to a contact.
     * Tries to load the image buffer from disk.
     */
    async sendOneProductImage(toolId, jid, imageUrl) {
        try {
            const sock = this.connections.get(toolId);
            if (!sock) return null;

            const buffer = loadProductImageBuffer(imageUrl);
            if (buffer) {
                return await sock.sendMessage(jid, { 
                    image: buffer,
                    mimetype: 'image/jpeg'
                });
            } else {
                console.warn(`[WhatsApp] Failed to load local image buffer for: ${imageUrl}`);
                return null;
            }
        } catch (err) {
            console.error(`[WhatsApp] Error sending product image:`, err.message);
            return null;
        }
    }

    /**
     * Drain handler: process a batch of enqueued messages (save all, then one pipeline run with combined message).
     */
    async handleBatchDrain(toolId, conversationId, batch) {
        if (!batch.length) return;
        const tool = await db.get('SELECT type FROM tools WHERE id = ?', toolId);
        let sock = this.connections.get(toolId);
        
        if (!sock) {
            console.warn('[WhatsApp] handleBatchDrain: no socket for toolId', toolId, '- batch not processed');
            return;
        }
        const first = batch[0];
        const context = {
            conversation: first.conversation,
            agent: first.agent,
            sender: first.sender,
            contactName: first.contactName,
            contactNumberForConv: first.contactNumberForConv,
            replyToJidForSend: first.replyToJidForSend
        };
        const conversation = await db.get('SELECT * FROM conversations WHERE id = ?', conversationId);
        const agent = await db.get('SELECT * FROM agents WHERE id = ?', context.agent?.id);
        if (!conversation || !agent) {
            console.warn('[WhatsApp] handleBatchDrain: conversation or agent not found', { conversationId, agentId: context.agent?.id });
            return;
        }
        if (!agent.is_active) {
            console.log('[WhatsApp] Agent inactive, saving batch but not sending response');
        }
        context.conversation = conversation;
        context.agent = agent;
        // Messages are already saved individually in handleIncomingMessage for "instant" visibility
        const firstMsgId = batch[0].inMsgId;
        
        console.log(`[WhatsApp] handleBatchDrain: processing AI response for batch of ${batch.length} messages`);
        this.getProfilePicture(agent.id, context.sender).catch(() => {});
        const combinedMessage = batch.map(m => m.content).join('\n\n');
        const normalizedPayload = {
            tenant_id: agent.user_id,
            conversation_id: conversationId,
            from: context.sender,
            message: combinedMessage,
            timestamp: Date.now()
        };
        await this.runPipelineAndSend(toolId, sock, context, normalizedPayload, { messageType: 'text' });
    }

    /**
     * Check if human intervention is needed based on message and response
     */
    async checkHumanIntervention(userMessage, aiResponse, conversation, userId) {
        try {
            const needsHelp = await humanInterventionService.checkForIntervention(
                userMessage, 
                aiResponse, 
                conversation, 
                userId
            );
            if (needsHelp) {
                console.log(`[WhatsApp] Human intervention flagged for conversation ${conversation.id}`);
            }
        } catch (error) {
            console.error('[WhatsApp] Human intervention check error:', error);
        }
    }

    /**
     * Handle outgoing messages (sent manually from WhatsApp by a human)
     * This catches messages sent directly from the WhatsApp app (not via our platform)
     */
    async handleOutgoingMessage(toolId, message, sender) {
        try {
            const whatsappMsgId = message.key?.id;
            const agent = await this.getAgentByToolId(toolId);
            if (!agent) {
                console.log(`[WhatsApp] No agent assigned to tool for outgoing message: ${toolId}`);
                return;
            }
            const agentId = agent.id;
            
            // For outgoing messages (fromMe), remoteJid might be in LID format
            // We need to resolve it to find the correct conversation
            let resolvedSender = sender;
            const store = this.stores.get(toolId);
            
            // If sender is LID format, try to resolve to phone number
            if (sender?.endsWith('@lid')) {
                // First, try our LID-to-phone mapping (built from incoming messages)
                const agentLidMap = this.lidToPhoneMap.get(toolId);
                if (agentLidMap?.has(sender)) {
                    resolvedSender = agentLidMap.get(sender);
                } else if (store?.contacts) {
                    // Fallback: Try to find the contact in store by LID
                    const contact = store.contacts[sender];
                    if (contact?.id && !contact.id.endsWith('@lid')) {
                        resolvedSender = contact.id;
                    } else {
                        // Try to find by iterating contacts
                        for (const [jid, contactInfo] of Object.entries(store.contacts)) {
                            if (jid.endsWith('@s.whatsapp.net') && contactInfo.lid === sender) {
                                resolvedSender = jid;
                                break;
                            }
                        }
                    }
                }
                
                // If still LID, try to find from existing conversations
                if (resolvedSender.endsWith('@lid')) {
                    const convWithLid = await db.get(`
                        SELECT contact_jid FROM conversations 
                        WHERE agent_id = ? AND contact_jid LIKE '%@s.whatsapp.net'
                        AND id IN (
                            SELECT DISTINCT conversation_id FROM messages 
                            WHERE content LIKE '%' || ? || '%' OR conversation_id IN (
                                SELECT id FROM conversations WHERE contact_jid = ?
                            )
                        )
                        LIMIT 1
                    `, agentId, sender, sender);
                    if (convWithLid?.contact_jid) {
                        resolvedSender = convWithLid.contact_jid;
                    }
                }
            }
            
            
            // FIRST: Check if this message was already sent by AI (memory check) or saved in DB
            if (whatsappMsgId) {
                if (this.sentByAiIds.has(whatsappMsgId)) {
                    console.log(`[WhatsApp] Skipping handleOutgoing - message sent by AI (memory hit): ${whatsappMsgId}`);
                    return;
                }
                const existingByWaId = await db.get('SELECT id, sender_type FROM messages WHERE whatsapp_id = ?', whatsappMsgId);
                if (existingByWaId) {
                    console.log(`[WhatsApp] Skipping - message already exists with whatsapp_id ${whatsappMsgId} (type: ${existingByWaId.sender_type})`);
                    return;
                }
                // Race: AI pipeline may not have inserted yet. Give it a moment then re-check so we don't mark as human / duplicate
                await new Promise((r) => setTimeout(r, 500));
                const existingAfterWait = await db.get('SELECT id, sender_type FROM messages WHERE whatsapp_id = ?', whatsappMsgId);
                if (existingAfterWait) {
                    console.log(`[WhatsApp] Skipping - message exists after wait (type: ${existingAfterWait.sender_type})`);
                    return;
                }
            }

            // Extract message text
            const messageText = this.extractMessageText(message);
            if (!messageText) {
                console.log(`[WhatsApp] Could not extract text from outgoing message`);
                return;
            }

            // Use resolved sender for lookups (handles LID to phone number conversion)
            const lookupJid = resolvedSender.includes('@') ? resolvedSender : `${resolvedSender}@s.whatsapp.net`;
            const contactNumber = resolvedSender.split('@')[0];
            const originalLid = sender?.endsWith('@lid') ? sender : null;
            
            console.log(`[WhatsApp] Outgoing human message to ${contactNumber}: ${messageText.substring(0, 50)}...`);

            // Find conversation by contact_jid, contact_number, OR original LID (flexible lookup)
            let conversation = await db.get(`
                SELECT * FROM conversations 
                WHERE agent_id = ? AND (contact_jid = ? OR contact_jid = ? OR contact_number = ?)
            `, agentId, lookupJid, originalLid || lookupJid, contactNumber);
            
            if (!conversation) {
                const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                await db.run(`
                    INSERT INTO conversations (id, agent_id, contact_jid, contact_number, contact_name, status, human_takeover)
                    VALUES (?, ?, ?, ?, ?, 'active', 1)
                `, conversationId, agentId, lookupJid, contactNumber, contactNumber);
                
                conversation = await db.get('SELECT * FROM conversations WHERE id = ?', conversationId);
                console.log(`[WhatsApp] Created new conversation for outgoing message: ${conversationId}`);
            }

            // Mark conversation as human takeover since human is responding
            if (!conversation.human_takeover) {
                await db.run('UPDATE conversations SET human_takeover = 1 WHERE id = ?', conversation.id);
            }

            const sixtySecondsAgo = new Date(Date.now() - 60 * 1000).toISOString();
            const recentDuplicate = await db.get(`
                SELECT id FROM messages 
                WHERE conversation_id = ? AND content = ? AND role = 'assistant'
                AND created_at > ?
            `, conversation.id, messageText, sixtySecondsAgo);

            if (recentDuplicate) {
                console.log(`[WhatsApp] Skipping duplicate - same content sent recently: ${recentDuplicate.id}`);
                return;
            }

            const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            await db.run(`
                INSERT INTO messages (id, conversation_id, role, content, sender_type, whatsapp_id, created_at)
                VALUES (?, ?, 'assistant', ?, 'human', ?, ?)
            `, messageId, conversation.id, messageText, whatsappMsgId, new Date().toISOString());

            await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?', conversation.id);

            console.log(`[WhatsApp] Saved outgoing human message: ${messageId}`);
        } catch (error) {
            console.error('[WhatsApp] Error handling outgoing message:', error);
        }
    }

    /**
     * Send a message from the platform (human intervention)
     */
    async sendMessage(agentId, conversationId, messageText, userId) {
        try {
            // Get conversation
            const conversation = await db.get('SELECT * FROM conversations WHERE id = ?', conversationId);
            if (!conversation) {
                throw new Error('Conversation non trouvée');
            }

            const agent = await db.get('SELECT * FROM agents WHERE id = ? AND user_id = ?', agentId, userId);
            if (!agent) {
                throw new Error('Agent non autorisé');
            }
            if (!agent.tool_id) {
                throw new Error('Aucun outil WhatsApp assigné à cet agent');
            }

            const sock = this.connections.get(agent.tool_id);
            if (!sock) {
                throw new Error('WhatsApp non connecté');
            }

            // Format recipient JID - prefer phone over LID for better delivery
            let recipientJid = resolveJidForSend(conversation) || resolveConversationJid(conversation);
            if (!recipientJid) {
                throw new Error('Contact JID invalide');
            }
            recipientJid = await this.resolveJidForSend(agent.tool_id, sock, recipientJid);
            if (recipientJid.endsWith('@s.whatsapp.net')) {
                console.log(`[WhatsApp] Sending to phone JID: ${recipientJid}`);
            }

            // Send message via WhatsApp
            const sendResult = await sock.sendMessage(recipientJid, { text: messageText });
            if (sendResult?.key?.id) {
                this.sentByAiIds.add(sendResult.key.id);
                setTimeout(() => this.sentByAiIds.delete(sendResult.key.id), 60000);
            }

            // Save message to database with sender_type = 'human'
            const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            await db.run(`
                INSERT INTO messages (id, conversation_id, role, content, sender_type, whatsapp_id, created_at)
                VALUES (?, ?, 'assistant', ?, 'human', ?, ?)
            `, messageId, conversationId, messageText, sendResult?.key?.id, new Date().toISOString());

            await db.run('UPDATE conversations SET human_takeover = 1 WHERE id = ?', conversationId);
            
            // Notify frontend
            void notifyConversationUpdate(conversationId, {
                id: messageId, role: 'assistant', content: messageText,
                whatsapp_id: sendResult?.key?.id, created_at: new Date().toISOString()
            });

            console.log(`[WhatsApp] Human message sent to ${conversation.contact_number}: ${messageText.substring(0, 50)}...`);

            return { success: true, messageId, sendResult };
        } catch (error) {
            console.error('[WhatsApp] Error sending message:', error);
            throw error;
        }
    }

    /**
     * Toggle human takeover mode for a conversation
     */
    async toggleHumanTakeover(conversationId, enabled) {
        try {
            await db.run('UPDATE conversations SET human_takeover = ? WHERE id = ?', enabled ? 1 : 0, conversationId);
            console.log(`[WhatsApp] Human takeover ${enabled ? 'enabled' : 'disabled'} for conversation ${conversationId}`);
            return { success: true };
        } catch (error) {
            console.error('[WhatsApp] Error toggling human takeover:', error);
            throw error;
        }
    }

    /**
     * Detect potential orders from messages
     */
    async detectOrder(message, userId, conversation) {
        try {
            const order = await orderDetector.analyzeMessage(message, userId, conversation);
            // #region agent log
            debugIngest({
                location: 'whatsapp.js:detectOrder',
                message: 'detectOrder result',
                data: {
                    orderCreated: !!order,
                    orderId: order?.id
                },
                timestamp: Date.now(),
                hypothesisId: 'H1'
            });
            // #endregion
            if (order) {
                console.log(`[WhatsApp] Order detected: ${order.id} - ${order.total_amount} ${order.currency}`);
            }
        } catch (error) {
            console.error('[WhatsApp] Order detection error:', error);
        }
    }

    /**
     * Analyze conversation for potential leads
     */
    async analyzeForLead(conversation, agentId, userId) {
        try {
            // Get recent messages from this conversation
            const messages = await db.all(`
                SELECT role, content FROM messages 
                WHERE conversation_id = ?
                ORDER BY created_at DESC
                LIMIT 20
            `, conversation.id);
            messages.reverse();

            if (messages.length < 2) {
                return; // Need at least 2 messages for meaningful analysis
            }

            // Analyze the conversation
            const analysis = await leadAnalyzer.analyzeConversation(conversation, messages, null, userId);

            if (analysis && analysis.shouldSuggest) {
                console.log(`[WhatsApp] Potential lead detected! Confidence: ${analysis.confidence}`);
                
                // Create suggested lead
                const lead = await leadAnalyzer.createSuggestedLead(
                    userId,
                    conversation,
                    agentId,
                    analysis
                );

                if (lead) {
                    console.log(`[WhatsApp] Created suggested lead: ${lead.name} (${lead.id})`);
                }
            }
        } catch (error) {
            console.error('[WhatsApp] Error in lead analysis:', error);
        }
    }

    /**
     * Check if current time is within agent's availability hours
     */
    checkAvailability(agent) {
        try {
            const now = new Date();
            const timezone = agent.availability_timezone || 'Europe/Paris';
            
            // Get current time in agent's timezone
            const options = { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false };
            const timeString = now.toLocaleTimeString('fr-FR', options);
            const [currentHour, currentMinute] = timeString.split(':').map(Number);
            const currentTime = currentHour * 60 + currentMinute;

            // Parse availability times
            const [startHour, startMin] = (agent.availability_start || '09:00').split(':').map(Number);
            const [endHour, endMin] = (agent.availability_end || '18:00').split(':').map(Number);
            const startTime = startHour * 60 + startMin;
            const endTime = endHour * 60 + endMin;

            // Check day of week (0 = Sunday, 1 = Monday, etc.)
            const dayOfWeek = now.toLocaleDateString('fr-FR', { timeZone: timezone, weekday: 'short' });
            const dayMap = { 'dim.': 0, 'lun.': 1, 'mar.': 2, 'mer.': 3, 'jeu.': 4, 'ven.': 5, 'sam.': 6 };
            const currentDay = dayMap[dayOfWeek] ?? now.getDay();
            
            const availableDays = (agent.availability_days || '1,2,3,4,5').split(',').map(Number);
            
            if (!availableDays.includes(currentDay)) {
                return false;
            }

            // Check time range
            return currentTime >= startTime && currentTime <= endTime;
        } catch (error) {
            console.error('[WhatsApp] Error checking availability:', error);
            return true; // Default to available if error
        }
    }

    /**
     * Sentiment analysis. Returns 'frustrated' | 'hesitant' | 'positive' | 'neutral'.
     * Used for sentiment_routing: frustrated → escalate, hesitant → hint for offer/FAQ.
     */
    analyzeSentiment(text) {
        const lowerText = text.toLowerCase();

        const negativeWords = [
            'problème', 'problem', 'erreur', 'error', 'bug', 'nul', 'mauvais', 'horrible',
            'déçu', 'mécontent', 'inacceptable', 'scandaleux', 'arnaque', 'voleur',
            'colère', 'furieux', 'énervé', 'frustré', 'plainte', 'remboursement',
            'angry', 'disappointed', 'terrible', 'awful', 'worst', 'hate', 'refund'
        ];

        const hesitantWords = [
            'peut-être', 'peut etre', 'je réfléchis', 'je reflechis', 'pas sûr', 'pas sur',
            'hésite', 'hesite', 'hésiter', 'hesiter', 'doute', 'pas certain', 'pas certaine',
            'maybe', 'not sure', 'thinking', 'considering', 'dunno', 'bof'
        ];

        const positiveWords = [
            'merci', 'super', 'génial', 'excellent', 'parfait', 'bravo', 'content',
            'satisfait', 'recommande', 'top', 'formidable', 'incroyable', 'love',
            'thanks', 'great', 'amazing', 'awesome', 'perfect', 'wonderful', 'best'
        ];

        const negativeCount = negativeWords.filter(word => lowerText.includes(word)).length;
        const hesitantCount = hesitantWords.filter(word => lowerText.includes(word)).length;
        const positiveCount = positiveWords.filter(word => lowerText.includes(word)).length;

        if (negativeCount > positiveCount && negativeCount >= 1) {
            return 'frustrated';
        }
        if (hesitantCount >= 1 && negativeCount === 0) {
            return 'hesitant';
        }
        if (positiveCount > negativeCount && positiveCount >= 1) {
            return 'positive';
        }
        return 'neutral';
    }

    extractMessageText(message) {
        const msg = message.message;
        if (!msg) return null;

        // Handle different message types
        if (msg.conversation) return msg.conversation;
        if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
        
        // Handle Polls
        const poll = msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3 || msg.poll;
        if (poll?.name) return `[Sondage] ${poll.name}`;
        if (poll) return '[Sondage]';

        // Handle WhatsApp Business catalog orders
        if (msg.orderMessage) {
            const order = msg.orderMessage;
            const total = order.totalAmount1000 ? (order.totalAmount1000 / 1000) : null;
            const currency = order.totalCurrencyCode || 'CFA';
            const items = order.itemCount || 1;
            const totalStr = total ? `${total.toLocaleString('fr-FR')} ${currency}` : 'N/A';
            return `[Commande] ${items} article(s) — ${totalStr} (total estimé)`;
        }

        if (msg.imageMessage?.caption) return msg.imageMessage.caption;
        if (msg.videoMessage?.caption) return msg.videoMessage.caption;
        if (msg.documentMessage?.caption) return msg.documentMessage.caption;
        if (msg.buttonsResponseMessage?.selectedButtonId) return msg.buttonsResponseMessage.selectedButtonId;
        if (msg.listResponseMessage?.singleSelectReply?.selectedRowId) return msg.listResponseMessage.singleSelectReply.selectedRowId;
        if (msg.templateButtonReplyMessage?.selectedId) return msg.templateButtonReplyMessage.selectedId;
        
        // For media without caption, return a placeholder
        if (msg.imageMessage) return '[Image]';
        if (msg.videoMessage) return '[Vidéo]';
        if (msg.audioMessage) return '[Audio]';
        if (msg.documentMessage) return '[Document]';
        if (msg.stickerMessage) return '[Sticker]';
        if (msg.contactMessage) return '[Contact]';
        if (msg.locationMessage) return '[Localisation]';

        return null;
    }

    /**
     * Disconnect WhatsApp for a tool.
     * @param {string} toolId - Tool ID
     * @param {boolean} clearSessionData - If true (Option A), session files are removed and next connection requires a new QR scan.
     */
    async disconnect(toolId, clearSessionData = true) {
        const pendingId = this.pendingReconnects.get(toolId);
        if (pendingId) {
            clearTimeout(pendingId);
            this.pendingReconnects.delete(toolId);
        }

        const sock = this.connections.get(toolId);
        if (sock) {
            try {
                await sock.logout();
            } catch (err) {
                console.error(`[WhatsApp] Error during logout:`, err);
            }
        }

        this.connections.delete(toolId);
        this.stores.delete(toolId);
        this.qrCodes.delete(toolId);
        this.lastQrLogTime.delete(toolId);
        this.statuses.delete(toolId);

        // DB: mark tool and agent as disconnected so UI and reconnect logic stay consistent
        try {
            await db.run('UPDATE tools SET status = ?, meta = ? WHERE id = ?', 'disconnected', JSON.stringify({}), toolId);
            const agent = await this.getAgentByToolId(toolId);
            if (agent) {
                await db.run('UPDATE agents SET whatsapp_connected = 0, whatsapp_number = NULL WHERE id = ?', agent.id);
            }
        } catch (e) { /* ignore */ }

        if (clearSessionData) {
            this.clearSession(toolId);
        }
    }

    /**
     * Clear all conversations and messages for an agent
     * Used when changing WhatsApp accounts
     */
    async clearConversations(agentId) {
        try {
            const messagesResult = await db.run(`
                DELETE FROM messages 
                WHERE conversation_id IN (
                    SELECT id FROM conversations WHERE agent_id = ?
                )
            `, agentId);
            const conversationsResult = await db.run('DELETE FROM conversations WHERE agent_id = ?', agentId);
            const blacklistResult = await db.run('DELETE FROM blacklist WHERE agent_id = ?', agentId);
            
            console.log(`[WhatsApp] Cleared data for agent ${agentId}: ${conversationsResult.rowCount} conversations, ${messagesResult.rowCount} messages, ${blacklistResult.rowCount} blacklist entries`);
            
            return {
                conversations: conversationsResult.rowCount,
                messages: messagesResult.rowCount,
                blacklist: blacklistResult.rowCount
            };
        } catch (error) {
            console.error(`[WhatsApp] Error clearing conversations:`, error);
            throw error;
        }
    }

    /**
     * Resolve best JID for sending (LID preferred for delivery with WhatsApp's protocol).
     * 1. Try onWhatsApp to fetch LID from server
     * 2. Fallback to store lidToPhoneMap
     * 3. Fallback to phone JID
     */
    async resolveJidForSend(toolId, sock, phoneJid) {
        if (!phoneJid?.endsWith('@s.whatsapp.net')) return phoneJid;

        try {
            if (typeof sock.onWhatsApp === 'function') {
                const results = await sock.onWhatsApp(phoneJid);
                const entry = Array.isArray(results) ? results[0] : results?.[0];
                if (entry?.lid && entry?.exists) {
                    console.log(`[WhatsApp] Using LID for delivery (onWhatsApp): ${phoneJid} -> ${entry.lid}`);
                    return entry.lid;
                }
            }
        } catch (e) {
            console.warn('[WhatsApp] onWhatsApp failed, using phone JID:', e?.message);
        }

        this.ensureLidMapFromStore(toolId);
        const lidMap = this.lidToPhoneMap.get(toolId);
        if (lidMap) {
            const normPhoneJid = normalizeJid(phoneJid);
            for (const [lid, pn] of lidMap.entries()) {
                if (pn === phoneJid || pn === normPhoneJid || normalizeJid(pn) === normPhoneJid) {
                    console.log(`[WhatsApp] Using LID for delivery (store): ${phoneJid} -> ${lid}`);
                    return lid;
                }
            }
        }
        return phoneJid;
    }

    /**
     * Ensure conversation exists with correct display name/number for a contact (e.g. livreur).
     * Call before sendMessage so when the outgoing message event fires, the conversation shows the right contact.
     */
    async ensureConversationDisplay(toolId, agentId, phoneJid, displayName, displayPhone) {
        const sock = this.connections.get(toolId);
        if (!sock) return;

        const normalized = normalizeJid(phoneJid);
        if (!normalized) return;

        try {
            const lid = await this.resolveJidForSend(toolId, sock, normalized);
            const phoneDigits = String(displayPhone || normalized).replace(/\D/g, '');
            const name = (displayName || displayPhone || normalized.split('@')[0] || '').trim() || null;

            let conv = await db.get(`
                SELECT id FROM conversations
                WHERE agent_id = ? AND (contact_jid = ? OR contact_jid = ? OR contact_number = ? OR REPLACE(REPLACE(contact_number, ' ', ''), '+', '') = ?)
                LIMIT 1
            `, agentId, lid, normalized, displayPhone || normalized.split('@')[0], phoneDigits);

            if (conv) {
                const newContactName = conv.saved_contact_name || name || conv.contact_name;
                await db.run('UPDATE conversations SET contact_name = ?, contact_number = ? WHERE id = ?', newContactName, displayPhone || normalized.split('@')[0], conv.id);
            } else {
                const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                await db.run(`
                    INSERT INTO conversations (id, agent_id, contact_jid, contact_number, contact_name, status, human_takeover)
                    VALUES (?, ?, ?, ?, ?, 'active', 0)
                `, conversationId, agentId, lid, displayPhone || normalized.split('@')[0], name);
            }
        } catch (e) {
            console.warn('[WhatsApp] ensureConversationDisplay failed:', e?.message);
        }
    }
    
    async sendMessage(toolId, to, text) {
        const sock = this.connections.get(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }

        const phoneJid = normalizeJid(to);
        if (!phoneJid) {
            throw new Error('Contact JID invalide');
        }
        const jid = await this.resolveJidForSend(toolId, sock, phoneJid);
        const result = await sock.sendMessage(jid, { text });

        return { success: true, messageId: result?.key?.id, sendResult: result };
    }

    /**
     * Send an automated/platform message (campaign, system, etc.) and persist it.
     * Important: must NOT flip human_takeover, and must insert quickly so outgoing capture can skip it.
     */
    async sendAutomatedMessageAndSave(toolId, to, text, { messageType = 'campaign' } = {}) {
        const sock = this.connections.get(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        const agent = await this.getAgentByToolId(toolId);
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        const phoneJid = normalizeJid(to);
        if (!phoneJid) {
            throw new Error('Contact JID invalide');
        }
        const jid = await this.resolveJidForSend(toolId, sock, phoneJid);

        const sendResult = await sock.sendMessage(jid, { text });
        const whatsappId = sendResult?.key?.id || null;

        // Ensure conversation exists (without setting human takeover)
        const contactNumber = String(to).includes('@') ? String(to).split('@')[0] : String(to);
        const phoneDigits = String(contactNumber || '').replace(/\D/g, '');
        let conversation = await db.get(
            `
                SELECT * FROM conversations
                WHERE agent_id = ?
                  AND (
                    contact_jid = ?
                    OR contact_jid = ?
                    OR contact_number = ?
                    OR REPLACE(REPLACE(contact_number, ' ', ''), '+', '') = ?
                  )
                LIMIT 1
            `,
            agent.id,
            jid,
            phoneJid,
            contactNumber,
            phoneDigits
        );

        if (!conversation) {
            const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            await db.run(
                `
                    INSERT INTO conversations (id, agent_id, contact_jid, contact_number, contact_name, status, human_takeover)
                    VALUES (?, ?, ?, ?, ?, 'active', 0)
                `,
                conversationId,
                agent.id,
                jid,
                contactNumber,
                null
            );
            conversation = await db.get('SELECT * FROM conversations WHERE id = ?', conversationId);
        }

        const msgId = uuidv4();
        await db.run(`
            INSERT INTO messages (id, conversation_id, role, content, sender_type, message_type, whatsapp_id, created_at)
            VALUES (?, ?, 'assistant', ?, 'ai', ?, ?, ?)
        `, msgId, conversation.id, text, messageType, whatsappId, new Date().toISOString());

        await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?', conversation.id);

        void notifyConversationUpdate(conversation.id, {
            id: msgId,
            role: 'assistant',
            content: text,
            whatsapp_id: whatsappId,
            message_type: messageType,
            created_at: new Date().toISOString()
        }, agent.user_id);

        return { success: true, messageId: whatsappId, sendResult };
    }

    /**
     * Send an automated/platform message to an existing conversation and persist it.
     * Unlike sendMessageAndSave, this must NOT enable human takeover.
     */
    async sendAutomatedMessageToConversationAndSave(toolId, conversationId, text, { messageType = 'workflow' } = {}) {
        const sock = this.connections.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        const conversation = await db.get('SELECT * FROM conversations WHERE id = ? AND agent_id = ?', conversationId, agent.id);
        if (!conversation) {
            throw new Error('Conversation non trouvée');
        }

        const recipientJid = resolveJidForSend(conversation) || resolveConversationJid(conversation);
        if (!recipientJid) {
            throw new Error('Contact JID invalide');
        }

        const result = await sock.sendMessage(recipientJid, { text });
        const whatsappId = result?.key?.id || null;

        const msgId = uuidv4();
        await db.run(`
            INSERT INTO messages (id, conversation_id, role, content, sender_type, message_type, whatsapp_id, created_at)
            VALUES (?, ?, 'assistant', ?, 'ai', ?, ?, ?)
        `, msgId, conversationId, text, messageType, whatsappId, new Date().toISOString());

        await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?', conversationId);

        void notifyConversationUpdate(conversationId, {
            id: msgId,
            role: 'assistant',
            content: text,
            whatsapp_id: whatsappId,
            message_type: messageType,
            created_at: new Date().toISOString()
        }, agent.user_id);

        return { success: true, messageId: whatsappId, sendResult: result };
    }

    getQRCode(toolId) {
        return this.qrCodes.get(toolId);
    }

    getStatus(toolId) {
        return this.statuses.get(toolId) || { status: 'disconnected', message: 'Non connecté' };
    }

    isConnected(toolId) {
        const status = this.statuses.get(toolId);
        const sock = this.connections.get(toolId);
        // Both the status must be 'connected' AND the socket must exist
        return status?.status === 'connected' && !!sock;
    }

    // ==================== SYNC FUNCTIONALITY ====================

    /**
     * Sync chats - Only updates existing conversations, doesn't create empty ones
     * New conversations are created automatically when messages arrive
     */
    async syncChats(toolId) {
        const sock = this.connections.get(toolId);
        const store = this.stores.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        
        // Gracefully handle case where socket is not ready yet (race condition)
        if (!sock) {
            console.log(`[WhatsApp] Sync skipped - socket not ready for tool ${toolId}`);
            return { synced: 0, message: 'Connexion en cours, veuillez réessayer dans quelques secondes' };
        }
        if (!agent) {
            console.log(`[WhatsApp] Sync skipped - no agent assigned to tool ${toolId}`);
            return { synced: 0, message: 'Aucun agent assigné à cet outil' };
        }

        try {
            this.syncStatuses.set(toolId, { status: 'syncing', message: 'Synchronisation en cours...', progress: 0 });
            console.log(`[WhatsApp] Starting chat sync for tool ${toolId}`);

            const existingConvs = await db.all('SELECT * FROM conversations WHERE agent_id = ?', agent.id);
            console.log(`[WhatsApp] Found ${existingConvs.length} existing conversations`);

            // Get contacts from store to update names (store can be keyed by phone JID or LID)
            const allContacts = store?.contacts || {};
            console.log(`[WhatsApp] Found ${Object.keys(allContacts).length} contacts in store`);
            this.ensureLidMapFromStore(toolId);
            const lidMap = this.lidToPhoneMap.get(toolId);

            let updated = 0;

            // Update contact names for existing conversations
            for (const conv of existingConvs) {
                try {
                    let contact = allContacts[conv.contact_jid];
                    if (!contact && lidMap) {
                        for (const [lid, phoneJid] of lidMap.entries()) {
                            if (phoneJid === conv.contact_jid) {
                                contact = allContacts[lid];
                                break;
                            }
                        }
                    }
                    if (contact) {
                        const newName = contact.name || contact.notify || contact.verifiedName;
                        if (newName && newName !== conv.contact_name && newName !== conv.contact_number) {
                            await db.run('UPDATE conversations SET contact_name = ? WHERE id = ?', newName, conv.id);
                            console.log(`[WhatsApp] Updated name for ${conv.contact_number}: ${conv.contact_name} -> ${newName}`);
                            updated++;
                        }
                    }
                    
                    this.syncStatuses.set(toolId, { 
                        status: 'syncing', 
                        message: `Mise à jour: ${updated} noms mis à jour`,
                        progress: Math.round(((existingConvs.indexOf(conv) + 1) / existingConvs.length) * 100)
                    });
                } catch (err) {
                    console.error(`[WhatsApp] Error updating conversation:`, err);
                }
            }

            this.lastSyncTime.set(toolId, Date.now());
            this.syncStatuses.set(toolId, { 
                status: 'completed', 
                message: `${existingConvs.length} conversations, ${updated} noms mis à jour`,
                progress: 100,
                lastSync: Date.now()
            });

            console.log(`[WhatsApp] Sync completed for tool ${toolId}: ${updated} names updated`);
            return { conversations: existingConvs.length, updated };
        } catch (error) {
            console.error(`[WhatsApp] Sync error for tool ${toolId}:`, error);
            this.syncStatuses.set(toolId, { status: 'error', message: error.message });
            throw error;
        }
    }

    /**
     * Sync existing conversations in background when reconnecting
     * This catches messages that might have been missed during disconnection
     */
    async syncExistingConversations(toolId) {
        try {
            const sock = this.connections.get(toolId);
            const store = this.stores.get(toolId);
            const agent = await this.getAgentByToolId(toolId);
            
            if (!sock || !store) {
                console.log(`[WhatsApp] Sync skipped - not ready for tool ${toolId}`);
                return;
            }
            if (!agent) {
                console.log(`[WhatsApp] Sync skipped - no agent assigned to tool ${toolId}`);
                return;
            }

            const conversations = await db.all('SELECT * FROM conversations WHERE agent_id = ? ORDER BY last_message_at DESC LIMIT 20', agent.id);
            console.log(`[WhatsApp] Background sync: checking ${conversations.length} conversations for tool ${toolId}`);

            let totalSynced = 0;
            for (const conv of conversations) {
                try {
                    // Try to get recent messages from store (official Baileys store method)
                    const storeMessages = await store.loadMessages(conv.contact_jid, 20);
                    if (storeMessages && Array.isArray(storeMessages)) {
                        for (const msg of storeMessages.slice(-20)) { // Check last 20 messages
                            const msgId = msg.key?.id;
                            if (!msgId) continue;

                            // Check if already exists
                            const exists = await db.get('SELECT id FROM messages WHERE whatsapp_id = ?', msgId);
                            if (exists) continue;

                            const messageText = this.extractMessageText(msg);
                            if (!messageText) continue;

                            const isFromMe = msg.key?.fromMe;
                            const role = isFromMe ? 'assistant' : 'user';
                            const senderType = isFromMe ? 'human' : null;

                            const newMsgId = `sync_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                            const syncCreatedAt = msg.messageTimestamp ? new Date(Number(msg.messageTimestamp) * 1000).toISOString() : new Date().toISOString();
                            await db.run(`
                                INSERT INTO messages (id, conversation_id, role, content, sender_type, whatsapp_id, created_at)
                                VALUES (?, ?, ?, ?, ?, ?, ?)
                            `, newMsgId, conv.id, role, messageText, senderType, msgId, syncCreatedAt);
                            totalSynced++;
                        }
                    }
                } catch (err) {
                    console.error(`[WhatsApp] Error syncing conversation ${conv.id}:`, err.message);
                }
            }

            if (totalSynced > 0) {
                console.log(`[WhatsApp] Background sync complete: synced ${totalSynced} messages`);
            }
        } catch (error) {
            console.error(`[WhatsApp] Background sync error:`, error);
        }
    }

    /**
     * Clean up empty conversations (no messages)
     */
    async cleanupEmptyConversations(toolId) {
        try {
            const agent = await this.getAgentByToolId(toolId);
            if (!agent) {
                return { deleted: 0, error: 'Aucun agent assigné à cet outil' };
            }
            const result = await db.run(`
                DELETE FROM conversations 
                WHERE agent_id = ? 
                AND id NOT IN (
                    SELECT DISTINCT conversation_id FROM messages
                )
            `, agent.id);
            
            console.log(`[WhatsApp] Cleaned up ${result.rowCount} empty conversations for tool ${toolId}`);
            return { deleted: result.rowCount };
        } catch (error) {
            console.error(`[WhatsApp] Cleanup error:`, error);
            return { deleted: 0, error: error.message };
        }
    }

    /**
     * Sync message history for a specific conversation
     */
    async syncMessages(toolId, conversationId, limit = 50) {
        const sock = this.connections.get(toolId);
        const store = this.stores.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        try {
            // Get conversation
            const conversation = await db.get('SELECT * FROM conversations WHERE id = ? AND agent_id = ?', conversationId, agent.id);
            if (!conversation) {
                throw new Error('Conversation non trouvée');
            }

            console.log(`[WhatsApp] Syncing messages for conversation ${conversationId}`);

            let messages = [];
            let synced = 0;
            
            // Method 1: Try to get messages from store
            if (store?.messages) {
                const jid = conversation.contact_jid;
                const storeMessages = store.messages[jid];
                if (storeMessages && Array.isArray(storeMessages)) {
                    messages = storeMessages.slice(-limit);
                    console.log(`[WhatsApp] Found ${messages.length} messages in store for ${jid}`);
                }
            }

            // Method 2: Try fetchMessageHistory if available
            if (messages.length === 0 && typeof sock.fetchMessageHistory === 'function') {
                try {
                    messages = await sock.fetchMessageHistory(limit, { jid: conversation.contact_jid }) || [];
                } catch (err) {
                    console.log(`[WhatsApp] fetchMessageHistory not available:`, err.message);
                }
            }
            
            for (const msg of messages) {
                try {
                    const msgKey = msg.key || {};
                    const msgId = msgKey.id;
                    
                    if (!msgId) continue;
                    
                    // Check if message already exists
                    const existingMsg = await db.get('SELECT id FROM messages WHERE whatsapp_id = ?', msgId);
                    if (existingMsg) continue;

                    const content = this.extractMessageText(msg);
                    if (!content) continue;

                    const role = msgKey.fromMe ? 'assistant' : 'user';
                    const newMsgId = uuidv4();
                    const timestamp = msg.messageTimestamp ? new Date(Number(msg.messageTimestamp) * 1000).toISOString() : new Date().toISOString();

                    await db.run(`
                        INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                    `, newMsgId, conversationId, role, content, msgId, timestamp);

                    synced++;
                } catch (err) {
                    console.error(`[WhatsApp] Error syncing message:`, err);
                }
            }

            // Update last message timestamp
            const lastMsg = await db.get('SELECT created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1', conversationId);
            if (lastMsg) {
                await db.run('UPDATE conversations SET last_message_at = ? WHERE id = ?', lastMsg.created_at, conversationId);
            }

            // Update conversion score if module is enabled
            try {
                const u = await db.get('SELECT * FROM users WHERE id = ?', agent.user_id);
                if (u && await hasModuleForUser(u, 'conversion_score')) {
                    await updateConversionScore(conversationId);
                }
            } catch (scoreErr) {
                console.warn(`[WhatsApp] Failed to update conversion score during sync: ${scoreErr.message}`);
            }

            console.log(`[WhatsApp] Synced ${synced} messages for conversation ${conversationId}`);
            return { synced, total: messages.length };
        } catch (error) {
            console.error(`[WhatsApp] Message sync error:`, error);
            return { synced: 0, message: 'Historique non disponible - les nouveaux messages seront synchronisés automatiquement' };
        }
    }

    /**
     * Get contacts - ONLY from conversations (more relevant for SaaS)
     * Enriched with WhatsApp contact names when available
     */
    async getContacts(toolId) {
        const store = this.stores.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!agent) {
            return { contacts: [] };
        }

        try {
            const conversations = await db.all(`
                SELECT 
                    c.contact_jid, 
                    c.contact_name, 
                    c.contact_number,
                    c.last_message_at,
                    COUNT(m.id) as message_count
                FROM conversations c
                LEFT JOIN messages m ON m.conversation_id = c.id
                WHERE c.agent_id = ?
                AND c.contact_jid NOT LIKE '%@g.us'
                AND c.contact_jid NOT LIKE '%broadcast%'
                AND c.contact_jid NOT LIKE '%@lid'
                AND c.contact_jid LIKE '%@s.whatsapp.net'
                GROUP BY c.id
                ORDER BY c.last_message_at DESC
            `, agent.id);
            
            this.ensureLidMapFromStore(toolId);
            const lidMap = this.lidToPhoneMap.get(toolId);
            const contacts = conversations.map(conv => {
                // Try to get a better name from WhatsApp contacts (store can be keyed by phone JID or LID)
                let whatsappContact = store?.contacts?.[conv.contact_jid];
                if (!whatsappContact && lidMap && store?.contacts) {
                    for (const [lid, phoneJid] of lidMap.entries()) {
                        if (phoneJid === conv.contact_jid) {
                            whatsappContact = store.contacts[lid];
                            break;
                        }
                    }
                }
                const whatsappName = whatsappContact?.name || whatsappContact?.notify || whatsappContact?.verifiedName;
                let bestName = conv.contact_name;
                if (whatsappName && whatsappName !== conv.contact_number) {
                    bestName = whatsappName;
                }
                if (!bestName || bestName === conv.contact_number) {
                    bestName = conv.contact_number;
                }
                return {
                    jid: normalizeJid(conv.contact_jid) || conv.contact_jid,
                    number: normalizeIvorianPhone(conv.contact_number),
                    name: bestName === conv.contact_number ? normalizeIvorianPhone(conv.contact_number) : bestName,
                    isMyContact: !!whatsappContact?.name,
                    lastMessageAt: conv.last_message_at,
                    messageCount: conv.message_count
                };
            });

            return contacts;
        } catch (error) {
            console.error(`[WhatsApp] Get contacts error:`, error);
            return [];
        }
    }

    /**
     * Get ALL contacts from Baileys store (not limited to conversations)
     * AND merge with existing platform conversations to ensure completeness.
     */
    async getStoreContacts(toolId, { q = '', limit = 2000 } = {}) {
        const store = this.stores.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!agent) return [];

        const safeLimit = Math.max(1, Math.min(parseInt(limit || 2000, 10) || 2000, 5000));
        const query = String(q || '').trim().toLowerCase();

        try {
            this.ensureLidMapFromStore(toolId);
            const lidMap = this.lidToPhoneMap.get(toolId);

            const outMap = new Map();

            // 1. Load known contacts from the database
            try {
                const dbContacts = await db.all(`
                    SELECT contact_jid, contact_number, contact_name, notify_name, saved_contact_name 
                    FROM conversations 
                    WHERE agent_id = ? 
                `, agent.id);

                for (const row of dbContacts) {
                    let jid = row.contact_jid;
                    if (jid.endsWith('@lid') && lidMap && lidMap.has(jid)) {
                        jid = lidMap.get(jid);
                    }
                    if (!jid.endsWith('@s.whatsapp.net')) continue;
                    jid = normalizeJid(jid) || jid;

                    const number = normalizeIvorianPhone(row.contact_number || jid.split('@')[0]);
                    const name = row.saved_contact_name || row.contact_name || row.notify_name || number;

                    if (query) {
                        const hay = `${name} ${number}`.toLowerCase();
                        if (!hay.includes(query)) continue;
                    }

                    outMap.set(jid, {
                        jid,
                        number,
                        name: name,
                        isMyContact: !!row.saved_contact_name,
                        isGroup: false
                    });
                }
            } catch (dbErr) {
                console.error('[WhatsApp] DB contacts merge error:', dbErr.message);
            }

            // 2. Load contacts from Baileys memory store
            const entries = Object.entries(store?.contacts || {});
            for (const [key, c] of entries) {
                const rawJid = c?.jid || c?.id || key;
                if (!rawJid || typeof rawJid !== 'string') continue;

                if (rawJid.includes('broadcast')) continue;
                const isGroup = rawJid.includes('@g.us');

                let jid = rawJid;
                // Filter for personal contacts (@s.whatsapp.net) and groups 
                // ONLY allow @lid if we have a name or it's mapped to a phone JID. 
                // Unmapped, nameless LIDs are likely group participants and not useful as "contacts".
                const isLid = jid.endsWith('@lid');
                const name = c?.name || c?.notify || c?.verifiedName || c?.pushName || null;
                
                // If it's a nameless LID, we might want to resolve it.
                // But to avoid clogging the UI, we only show it if it has a name OR we can map it to a phone.
                if (isLid && !name) {
                    const mapped = lidMap?.get(rawJid);
                    if (mapped) {
                        jid = mapped;
                    } else {
                        // Background resolution for next time
                        const sock = this.connections.get(toolId);
                        if (sock && !this.syncStatuses.get(toolId)?.isResolving) {
                             // We don't await this to keep the API fast
                             sock.onWhatsApp([rawJid]).then(results => {
                                 if (results?.[0]?.exists) {
                                     this.lidToPhoneMap.get(toolId)?.set(rawJid, results[0].jid);
                                 }
                             }).catch(() => {});
                        }
                        continue; // Skip nameless, unmapped LIDs for now
                    }
                }

                if (!jid.endsWith('@s.whatsapp.net') && !isLid && !isGroup) continue;
                if (jid.endsWith('@s.whatsapp.net')) {
                    jid = normalizeJid(jid) || jid;
                }

                const number = normalizeIvorianPhone(jid.split('@')[0]);
                if (!number && !isGroup) continue;

                const displayName = (name && String(name).trim()) ? String(name).trim() : number;

                if (query) {
                    const hay = `${displayName} ${number}`.toLowerCase();
                    if (!hay.includes(query)) continue;
                }

                const existing = outMap.get(jid);
                let finalName = displayName;
                if (existing && existing.name !== existing.number && displayName === number) {
                    finalName = existing.name;
                }

                outMap.set(jid, {
                    jid,
                    number,
                    name: finalName,
                    isMyContact: existing ? (existing.isMyContact || !!c?.name || !!c?.notify) : (!!c?.name || !!c?.notify),
                    isGroup,
                    isFromSync: true
                });
            }

            const out = Array.from(outMap.values());
            
            // If we have zero contacts and history sync is running, return a placeholder or at least the DB ones
            if (out.length === 0 && store?.isSyncingHistory) {
                console.log(`[WhatsApp] Store empty but sync in progress for tool ${toolId}`);
            }

            const limitedOut = out.slice(0, safeLimit);
            console.log(`[WhatsApp] getStoreContacts tool ${toolId}: Found ${out.length} eligible contacts, returning ${limitedOut.length}`);

            limitedOut.sort((a, b) => {
                const an = String(a.name || '').toLowerCase();
                const bn = String(b.name || '').toLowerCase();
                if (an < bn) return -1;
                if (an > bn) return 1;
                return String(a.number || '').localeCompare(String(b.number || ''));
            });

            return limitedOut;
        } catch (error) {
            console.error('[WhatsApp] Get store contacts error:', error);
            return [];
        }
    }

    /**
     * Get sync status for an agent
     */
    getSyncStatus(toolId) {
        return this.syncStatuses.get(toolId) || { status: 'idle', message: 'Pas de synchronisation en cours' };
    }

    /**
     * Get last sync time for an agent
     */
    getLastSyncTime(toolId) {
        return this.lastSyncTime.get(toolId) || null;
    }

    /**
     * Send a manual message and save to conversation
     */
    async sendMessageAndSave(toolId, conversationId, text) {
        const sock = this.connections.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        // Get conversation
        const conversation = await db.get('SELECT * FROM conversations WHERE id = ? AND agent_id = ?', conversationId, agent.id);
        if (!conversation) {
            throw new Error('Conversation non trouvée');
        }

        // Plan & Trial check
        const user = await db.get('SELECT * FROM users WHERE id = ?', agent.user_id);
        const { getPlan, getEffectivePlanName } = await import('../config/plans.js');
        const effectivePlanName = await getEffectivePlanName(user?.plan, user);
        const plan = await getPlan(effectivePlanName);

        if (plan.limits.whatsapp_accounts <= 0) {
            throw new Error('Votre plan actuel ne permet pas d\'envoyer des messages WhatsApp. Veuillez renouveler votre abonnement.');
        }

        let recipientJid = resolveJidForSend(conversation) || resolveConversationJid(conversation);
        if (!recipientJid) {
            throw new Error('Contact JID invalide');
        }
        recipientJid = await this.resolveJidForSend(toolId, sock, recipientJid);
        if (recipientJid.endsWith('@s.whatsapp.net')) {
            console.log(`[WhatsApp] sendMessageAndSave to phone JID: ${recipientJid}`);
        }
        const result = await sock.sendMessage(recipientJid, { text });
        if (result?.key?.id) {
            this.sentByAiIds.add(result.key.id);
            setTimeout(() => this.sentByAiIds.delete(result.key.id), 60000);
        }

        const msgId = uuidv4();
        await db.run(`
            INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, sender_type, created_at)
            VALUES (?, ?, 'assistant', ?, ?, 'manual', 'human', ?)
        `, msgId, conversationId, text, result.key.id, new Date().toISOString());

        await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP, human_takeover = 1 WHERE id = ?', conversationId);

        // Notify frontend
        notifyConversationUpdate(conversationId, {
            id: msgId,
            conversation_id: conversationId,
            role: 'assistant',
            content: text,
            whatsapp_id: result.key.id,
            message_type: 'manual',
            sender_type: 'human',
            created_at: new Date().toISOString()
        }, agent.user_id);

        return { success: true, messageId: msgId, whatsappId: result.key.id };
    }

    /**
     * Send a voice message and save to conversation
     */
    async sendVoiceAndSave(toolId, conversationId, filePath) {
        const sock = this.connections.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        // Get conversation
        const conversation = await db.get('SELECT * FROM conversations WHERE id = ? AND agent_id = ?', conversationId, agent.id);
        if (!conversation) {
            throw new Error('Conversation non trouvée');
        }

        let recipientJid = resolveJidForSend(conversation) || resolveConversationJid(conversation);
        if (!recipientJid) {
            throw new Error('Contact JID invalide');
        }
        recipientJid = await this.resolveJidForSend(toolId, sock, recipientJid);

        const msgId = uuidv4();
        const uploadsDir = join(__dirname, '..', '..', 'uploads', 'messages');
        if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });

        const rawBuffer = readFileSync(filePath);
        const tempRawPath = join(uploadsDir, `raw_${msgId}.tmp`);
        writeFileSync(tempRawPath, rawBuffer);

        // 1. Convert to proper Ogg/Opus for WhatsApp Mobile
        const whatsappOggPath = join(uploadsDir, `whatsapp_${msgId}.ogg`);
        await execPromise(`ffmpeg -i "${tempRawPath}" -c:a libopus -b:a 32k -application voip "${whatsappOggPath}"`);
        const whatsappBuffer = readFileSync(whatsappOggPath);

        // 2. Send to WhatsApp
        const result = await sock.sendMessage(recipientJid, { 
            audio: whatsappBuffer, 
            ptt: true,
            mimetype: 'audio/ogg; codecs=opus'
        });
        if (result?.key?.id) {
            this.sentByAiIds.add(result.key.id);
            setTimeout(() => this.sentByAiIds.delete(result.key.id), 60000);
        }

        // 3. Convert to MP3 for dashboard
        const destPath = join(uploadsDir, `${msgId}.mp3`);
        try {
            await execPromise(`ffmpeg -i "${tempRawPath}" -vn -ar 16000 -ac 1 -b:a 64k -codec:a libmp3lame "${destPath}"`);
        } catch (e) {
            console.warn('[WhatsApp] Dashboard conversion failed:', e.message);
        }

        // 4. Cleanup
        try {
            if (existsSync(tempRawPath)) rmSync(tempRawPath);
            if (existsSync(whatsappOggPath)) rmSync(whatsappOggPath);
        } catch (e) {}

        const finalMediaUrl = `${msgId}.mp3`;
        await db.run(`
            INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, media_url, sender_type, created_at)
            VALUES (?, ?, 'assistant', '[Audio]', ?, 'audio', ?, 'human', ?)
        `, msgId, conversationId, result.key.id, finalMediaUrl, new Date().toISOString());

        await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP, human_takeover = 1 WHERE id = ?', conversationId);

        // Notify frontend
        notifyConversationUpdate(conversationId, {
            id: msgId,
            conversation_id: conversationId,
            role: 'assistant',
            content: '[Audio]',
            media_url: finalMediaUrl,
            whatsapp_id: result.key.id,
            message_type: 'audio',
            sender_type: 'human',
            created_at: new Date().toISOString()
        }, agent.user_id);

        return { success: true, messageId: msgId, whatsappId: result.key.id };
    }

    /**
     * Send an image or video message and save to conversation
     */
    async sendMediaAndSave(toolId, conversationId, filePath, { caption = '', mimetype = '', messageType = 'image' } = {}) {
        const sock = this.connections.get(toolId);
        const agent = await this.getAgentByToolId(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }
        if (!agent) {
            throw new Error('Aucun agent assigné à cet outil');
        }

        // Get conversation
        const conversation = await db.get('SELECT * FROM conversations WHERE id = ? AND agent_id = ?', conversationId, agent.id);
        if (!conversation) {
            throw new Error('Conversation non trouvée');
        }

        let recipientJid = resolveJidForSend(conversation) || resolveConversationJid(conversation);
        if (!recipientJid) {
            throw new Error('Contact JID invalide');
        }
        recipientJid = await this.resolveJidForSend(toolId, sock, recipientJid);

        const msgId = uuidv4();
        const uploadsDir = join(__dirname, '..', '..', 'uploads', 'messages');
        if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });

        const rawBuffer = readFileSync(filePath);
        const ext = mimetype.includes('video') || messageType === 'video' ? '.mp4' : (mimetype.includes('png') ? '.png' : '.jpg');
        const finalFilename = `${msgId}${ext}`;
        const destPath = join(uploadsDir, finalFilename);
        writeFileSync(destPath, rawBuffer);

        // Send to WhatsApp
        let result;
        if (messageType === 'video' || mimetype.includes('video')) {
            result = await sock.sendMessage(recipientJid, { 
                video: rawBuffer, 
                caption: caption || '',
                mimetype: mimetype || 'video/mp4'
            });
        } else {
            result = await sock.sendMessage(recipientJid, { 
                image: rawBuffer, 
                caption: caption || '',
                mimetype: mimetype || 'image/jpeg'
            });
        }
        if (result?.key?.id) {
            this.sentByAiIds.add(result.key.id);
            setTimeout(() => this.sentByAiIds.delete(result.key.id), 60000);
        }

        const finalMediaUrl = finalFilename;
        const contentText = caption ? caption : (messageType === 'video' ? '[Vidéo]' : '[Image]');

        await db.run(`
            INSERT INTO messages (id, conversation_id, role, content, whatsapp_id, message_type, media_url, sender_type, created_at)
            VALUES (?, ?, 'assistant', ?, ?, ?, ?, 'human', ?)
        `, msgId, conversationId, contentText, result?.key?.id || null, messageType, finalMediaUrl, new Date().toISOString());

        await db.run('UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP, human_takeover = 1 WHERE id = ?', conversationId);

        // Notify frontend
        void notifyConversationUpdate(conversationId, {
            id: msgId,
            conversation_id: conversationId,
            role: 'assistant',
            content: contentText,
            media_url: finalMediaUrl,
            whatsapp_id: result?.key?.id || null,
            message_type: messageType,
            sender_type: 'human',
            created_at: new Date().toISOString()
        }, agent.user_id);

        return { success: true, messageId: msgId, whatsappId: result?.key?.id };
    }


    /**
     * Get new messages since a specific timestamp
     */
    async getNewMessages(toolId, since) {
        const agent = await this.getAgentByToolId(toolId);
        if (!agent) return [];
        const conversations = await db.all(`
            SELECT c.id, c.contact_name, c.contact_number, m.id as message_id, m.role, m.content, m.created_at
            FROM conversations c
            JOIN messages m ON m.conversation_id = c.id
            WHERE c.agent_id = ? AND m.created_at > ?
            ORDER BY m.created_at ASC
        `, agent.id, since);

        return conversations;
    }

    /**
     * Update contact info in database from Baileys contact data.
     * contact.name = Name saved in YOUR WhatsApp contacts; contact.notify = name they set on WhatsApp.
     * Handles LID: resolves to phone JID via contact.jid or lidToPhoneMap.
     */
    async updateContactInDB(agentId, contact) {
        try {
            const rawId = contact.id || contact.jid;
            if (!rawId) return;
            const agentRow = await db.get('SELECT tool_id FROM agents WHERE id = ?', agentId);
            const toolId = agentRow?.tool_id || null;

            let phoneJid = rawId;
            if (rawId.endsWith('@lid')) {
                if (contact.jid && contact.jid.endsWith('@s.whatsapp.net')) {
                    phoneJid = contact.jid;
                } else {
                    if (toolId) {
                        this.ensureLidMapFromStore(toolId);
                        phoneJid = this.lidToPhoneMap.get(toolId)?.get(rawId) || rawId;
                    }
                }
                if (!phoneJid.endsWith('@s.whatsapp.net')) return;
            } else if (!rawId.endsWith('@s.whatsapp.net')) {
                return;
            }

            // Find conversation by phone JID or by raw LID (conversations may be stored with contact_jid = LID)
            let conversation;
            if (rawId.endsWith('@lid')) {
                conversation = await db.get('SELECT id, contact_name, saved_contact_name FROM conversations WHERE agent_id = ? AND (contact_jid = ? OR contact_jid = ?)', agentId, phoneJid, rawId);
            } else {
                conversation = await db.get('SELECT id, contact_name, saved_contact_name FROM conversations WHERE agent_id = ? AND contact_jid = ?', agentId, phoneJid);
            }
            if (!conversation) return;

            const contactNumber = phoneJid.split('@')[0];
            const savedName = contact.name;
            const notifyName = contact.notify;
            const updates = [];
            const values = [];
            const currentName = conversation.contact_name;

            if (savedName && savedName !== contactNumber) {
                updates.push('saved_contact_name = ?', 'contact_name = ?');
                values.push(savedName, savedName);
            } else if (notifyName) {
                updates.push('notify_name = ?', 'push_name = ?');
                values.push(notifyName, notifyName);
                if (!conversation.saved_contact_name && (!currentName || currentName === contactNumber)) {
                    updates.push('contact_name = ?');
                    values.push(notifyName);
                }
            }

            if (updates.length > 0) {
                values.push(conversation.id);
                await db.run(`UPDATE conversations SET ${updates.join(', ')} WHERE id = ?`, ...values);
                console.log(`[WhatsApp] Updated contact in DB: ${phoneJid} -> saved: "${savedName || ''}", notify: "${notifyName || ''}"`);
            }
        } catch (error) {
            console.error('[WhatsApp] Error updating contact in DB:', error.message);
        }
    }

    /**
     * Resolve contact JID to phone JID (numéro@s.whatsapp.net).
     * Baileys profilePictureUrl/fetchStatus expect this format; LID fails.
     */
    async resolveToPhoneJid(agentIdOrToolId, contactJid) {
        if (!contactJid) return contactJid;
        if (contactJid.endsWith('@s.whatsapp.net')) return contactJid;
        if (contactJid.endsWith('@lid')) {
            let toolId = agentIdOrToolId;
            if (!this.lidToPhoneMap.has(toolId)) {
                const agentRow = await db.get('SELECT tool_id FROM agents WHERE id = ?', agentIdOrToolId);
                toolId = agentRow?.tool_id || agentIdOrToolId;
            }
            this.ensureLidMapFromStore(toolId);
            const phoneJid = this.lidToPhoneMap.get(toolId)?.get(contactJid);
            return phoneJid || contactJid;
        }
        return contactJid;
    }

    /**
     * Get profile picture URL for a contact (with caching).
     * Baileys: sock.profilePictureUrl(jid, 'image'|'preview') - jid must be numéro@s.whatsapp.net.
     * Returns null if connection is closed/unstable or socket not available.
     */
    async getProfilePicture(agentId, contactJid) {
        const conversation = await db.get(`
            SELECT profile_picture, profile_picture_updated, contact_number
            FROM conversations
            WHERE agent_id = ? AND contact_jid = ?
        `, agentId, contactJid);
        
        if (conversation?.profile_picture) {
            const updatedAt = conversation.profile_picture_updated ? new Date(conversation.profile_picture_updated) : null;
            const now = new Date();
            const hoursSinceUpdate = updatedAt ? (now - updatedAt) / (1000 * 60 * 60) : 999;
            
            // Return cached if less than 24 hours old
            if (hoursSinceUpdate < 24) {
                return conversation.profile_picture;
            }
        }
        
        const agentRow = await db.get('SELECT tool_id FROM agents WHERE id = ?', agentId);
        const toolId = agentRow?.tool_id || null;
        const sock = toolId ? this.connections.get(toolId) : null;
        if (!sock) {
            return conversation?.profile_picture || null;
        }

        let phoneJid = await this.resolveToPhoneJid(agentId, contactJid);
        if (!phoneJid.endsWith('@s.whatsapp.net')) {
            // Fallback: use contact_number from conversation when LID has no mapping yet
            if (contactJid.endsWith('@lid') && conversation?.contact_number) {
                const num = String(conversation.contact_number).replace(/\D/g, '');
                if (num) phoneJid = num + '@s.whatsapp.net';
            }
            if (!phoneJid.endsWith('@s.whatsapp.net')) {
                return conversation?.profile_picture || null;
            }
        }

        let pictureUrl = null;
        let thumbnailUrl = null;
        try {
            try {
                pictureUrl = await sock.profilePictureUrl(phoneJid, 'image').catch(() => null);
            } catch (_) {}
            if (pictureUrl) {
                try {
                    await db.run(`UPDATE conversations SET profile_picture = ?, profile_picture_updated = CURRENT_TIMESTAMP WHERE agent_id = ? AND contact_jid = ?`, pictureUrl, agentId, contactJid);
                } catch (_) {}
                return pictureUrl;
            }
            try {
                thumbnailUrl = await sock.profilePictureUrl(phoneJid, 'preview').catch(() => null);
            } catch (_) {}
            if (thumbnailUrl) {
                try {
                    await db.run(`UPDATE conversations SET profile_picture = ?, profile_picture_updated = CURRENT_TIMESTAMP WHERE agent_id = ? AND contact_jid = ?`, thumbnailUrl, agentId, contactJid);
                } catch (_) {}
            }
            return thumbnailUrl || null;
        } catch (_) {
            return conversation?.profile_picture || null;
        }
    }

    /**
     * Get profile pictures for multiple contacts
     */
    async getProfilePictures(agentId, contactJids) {
        const pictures = {};
        
        for (const jid of contactJids) {
            const url = await this.getProfilePicture(agentId, jid);
            if (url) {
                pictures[jid] = url;
            }
        }
        
        return pictures;
    }

    /**
     * Update conversation with profile picture
     */
    async updateConversationProfilePicture(agentId, conversationId) {
        const conversation = await db.get('SELECT contact_jid FROM conversations WHERE id = ?', conversationId);
        
        if (!conversation) {
            return null;
        }

        const pictureUrl = await this.getProfilePicture(agentId, conversation.contact_jid);
        
        if (pictureUrl) {
            await db.run('UPDATE conversations SET profile_picture = ? WHERE id = ?', pictureUrl, conversationId);
        }
        
        return pictureUrl;
    }

    /**
     * Reconnect all agents that were previously connected
     * Called on server startup to restore WhatsApp connections
     */
    async reconnectAllAgents() {
        try {
            // Get agents that were connected and whose tool still exists (tool may have been deleted)
            const connectedAgents = await db.all(
                `SELECT a.id, a.name, a.tool_id FROM agents a
                 INNER JOIN tools t ON t.id = a.tool_id
                 WHERE a.whatsapp_connected = 1 AND a.is_active = 1 AND a.tool_id IS NOT NULL`
            );

            const list = Array.isArray(connectedAgents) ? connectedAgents : [];
            if (list.length === 0) {
                console.log('[WhatsApp] No agents to reconnect');
                return { reconnected: 0, failed: 0 };
            }

            console.log(`[WhatsApp] Attempting to reconnect ${list.length} agent(s)...`);

            let reconnected = 0;
            let failed = 0;

            for (const agent of list) {
                const toolId = agent.tool_id;
                if (!toolId) {
                    failed++;
                    continue;
                }
                try {
                    console.log(`[WhatsApp] Reconnecting agent "${agent.name}" (tool: ${toolId})...`);

                    await this.connect(toolId, false);

                    await new Promise(resolve => setTimeout(resolve, 2000));

                    reconnected++;
                } catch (error) {
                    console.error(`[WhatsApp] Failed to reconnect agent ${agent.id}:`, error.message);

                    await db.run('UPDATE agents SET whatsapp_connected = 0 WHERE id = ?', agent.id);

                    failed++;
                }
            }

            console.log(`[WhatsApp] Reconnection complete: ${reconnected} succeeded, ${failed} failed`);
            return { reconnected, failed };
        } catch (error) {
            console.error('[WhatsApp] Error during reconnection:', error);
            return { reconnected: 0, failed: 0, error: error.message };
        }
    }

    /**
     * Send a WhatsApp Status (Story) to status@broadcast
     * @param {string} toolId
     * @param {Object} payload - { type: 'text'|'image'|'video', text, backgroundColor, font, mediaUrl, caption, mimeType }
     */
    async sendStatus(toolId, payload) {
        const sock = this.connections.get(toolId);
        if (!sock) {
            throw new Error('WhatsApp non connecté');
        }

        const { type = 'text', text, backgroundColor, font, mediaUrl, caption, mimeType, statusId } = payload;

        // Options prerequisites for visibility
        const store = this.stores.get(toolId);
        // We filter for personal JIDs to avoid sending to groups in statusJidList
        const statusJidList = store ? Object.keys(store.contacts).filter(jid => jid.endsWith('@s.whatsapp.net')) : [];
        
        // Fetch known contacts from the database to ensure a comprehensive broadcast list
        try {
            const agentRow = await db.get('SELECT id FROM agents WHERE tool_id = ?', toolId);
            if (agentRow) {
                const dbContacts = await db.all('SELECT DISTINCT contact_jid FROM conversations WHERE agent_id = ? AND contact_jid LIKE ?', agentRow.id, '%@s.whatsapp.net');
                for (const row of dbContacts) {
                    if (!statusJidList.includes(row.contact_jid)) {
                        statusJidList.push(row.contact_jid);
                    }
                }
            }
        } catch (err) {
            console.error('[WhatsApp] Error fetching contacts for status broadcast:', err);
        }

        // Add self JID to make sure sender explicitly receives its own status view
        if (sock?.user?.id) {
            const selfJid = jidNormalizedUser(sock.user.id);
            if (!statusJidList.includes(selfJid)) {
                statusJidList.push(selfJid);
            }
        }

        if (statusJidList.length === 0) {
            console.warn('[WhatsApp] No contacts found in store or DB. Status might fail or be invisible.');
        }
        
        const options = { 
            broadcast: true,
            statusJidList
        };

        let message;

        if (type === 'text') {
            if (!text?.trim()) throw new Error('Le texte du statut est requis');
            
            let colorHex = backgroundColor || '#128C7E';
            if (!colorHex.startsWith('#')) colorHex = '#' + colorHex;
            
            // Unsigned 32-bit ARGB for backgroundArgb property
            const colorUnsigned = parseInt('FF' + colorHex.replace('#', ''), 16) >>> 0;
            
            message = { 
                text: text.trim(),
                backgroundArgb: colorUnsigned, // Standard proto field
                font: font !== undefined ? Number(font) : 2
            };
            
            options.backgroundColor = colorHex;
            options.font = font !== undefined ? Number(font) : 2;
        } else {
            // Resolve media to Buffer if it's a local /api/ path
            let mediaSource = mediaUrl;
            let resolvedMimeType = mimeType;

            if (mediaUrl && (mediaUrl.startsWith('/api/') || (!mediaUrl.includes('://') && mediaUrl.includes('/api/')))) {
                // Ensure mediaUrl is the relative part if it was already prefixed with a local domain
                const relativeUrl = mediaUrl.includes('/api/') ? '/api/' + mediaUrl.split('/api/')[1] : mediaUrl;
                
                // Determine absolute URL (for Baileys to fetch it via HTTP)
                const baseUrl = (process.env.BASE_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/$/, '');
                mediaSource = baseUrl + relativeUrl;
                
                // Log resolution for debugging
                console.log(`[WhatsApp Debug] Resolving virtual path: "${mediaUrl}" -> URL: "${mediaSource}"`);
                
                // Still try to find it on disk to optimize and infer mimetype if missing
                let localFilepath = null;
                if (relativeUrl.startsWith('/api/whatsapp/status/media/')) {
                    const filename = relativeUrl.split('/').pop();
                    localFilepath = join(__dirname, '..', '..', 'uploads', 'status', filename);
                } else if (relativeUrl.startsWith('/api/products/image/')) {
                    const filename = relativeUrl.split('/').pop();
                    localFilepath = join(__dirname, '..', '..', 'uploads', 'products', filename);
                }

                if (localFilepath && existsSync(localFilepath)) {
                    try {
                        mediaSource = readFileSync(localFilepath);
                        console.log(`[WhatsApp Debug] Successfully read from disk: "${localFilepath}" (Size: ${mediaSource.length})`);
                        if (!resolvedMimeType) {
                            const ext = localFilepath.split('.').pop().toLowerCase();
                            resolvedMimeType = { 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif', 'webp': 'image/webp', 'mp4': 'video/mp4' }[ext] || (ext === 'mp4' ? 'video/mp4' : 'image/jpeg');
                        }
                    } catch (readErr) {
                        console.error(`[WhatsApp Debug] Failed to read disk file: "${localFilepath}"`, readErr.message);
                    }
                } else {
                    console.warn(`[WhatsApp Debug] Disk file not found at "${localFilepath}". Proceeding with URL: "${mediaSource}"`);
                }
            }

            if (type === 'image') {
                if (!mediaSource) throw new Error("L'URL ou le contenu de l'image est requis");
                message = {
                    image: Buffer.isBuffer(mediaSource) ? mediaSource : { url: mediaSource.trim() },
                    caption: caption?.trim() || undefined,
                    mimetype: resolvedMimeType || 'image/jpeg'
                };
            } else if (type === 'video') {
                if (!mediaSource) throw new Error("L'URL ou le contenu de la vidéo est requis");
                message = {
                    video: Buffer.isBuffer(mediaSource) ? mediaSource : { url: mediaSource.trim() },
                    caption: caption?.trim() || undefined,
                    mimetype: resolvedMimeType || 'video/mp4'
                };
            } else if (type === 'product') {
                if (!mediaSource) {
                    console.warn(`[WhatsApp] Status type 'product' used without mediaSource for ID: ${statusId || 'unknown'}. Skipping image.`);
                    return; // Avoid crashing the job
                }
                message = {
                    image: Buffer.isBuffer(mediaSource) ? mediaSource : { url: mediaSource.trim() },
                    caption: caption?.trim() || undefined,
                    mimetype: resolvedMimeType || 'image/jpeg'
                };
            } else {
                throw new Error(`Type de statut non supporté: ${type}`);
            }
        }

        console.log(`[WhatsApp] Sending status (${type}) for tool ${toolId} to ${statusJidList.length} contacts`);
        
        try {
            const result = await sock.sendMessage('status@broadcast', message, options);
            console.log(`[WhatsApp] Status sent successfully for tool ${toolId}: ${result?.key?.id}`);
            return { success: true, messageId: result?.key?.id, key: result.key };
        } catch (sendErr) {
            console.error('[WhatsApp] sendMessage error:', {
                toolId,
                type,
                error: sendErr.message,
                stack: sendErr.stack
            });
            throw sendErr;
        }
    }


    /**
     * Send a WhatsApp native Poll message
     * @param {string} toolId
     * @param {string} jid - recipient JID or phone number
     * @param {string} question - poll question
     * @param {string[]} options - list of answer choices (2 to 12)
     * @param {boolean} allowMultiple - whether voters can pick multiple options
     */
    async sendPoll(toolId, jid, question, options, allowMultiple = false) {
        const sock = this.connections.get(toolId);
        if (!sock) throw new Error('WhatsApp non connecté pour cet outil');

        // Normalise JID: resolve LID first, then ensure clean numeric-only JID for phone numbers
        let recipientJid = await this.resolveToPhoneJid(toolId, jid);
        if (recipientJid.endsWith('@s.whatsapp.net')) {
            const phone = recipientJid.split('@')[0].replace(/\D/g, '');
            recipientJid = `${phone}@s.whatsapp.net`;
        } else if (!recipientJid.includes('@')) {
            recipientJid = recipientJid.replace(/\D/g, '') + '@s.whatsapp.net';
        }

        // Ensure options are clean strings (Baileys requirement)
        const cleanOptions = Array.isArray(options) ? options.map(o => String(o).trim()) : [];
        if (cleanOptions.length < 2) throw new Error('Un sondage nécessite au moins 2 options');

        const pollMessage = {
            poll: {
                name: String(question).trim(),
                values: cleanOptions,
                selectableCount: allowMultiple ? cleanOptions.length : 1
            }
        };

        console.log(`[WhatsApp] Sending poll to ${recipientJid} for tool ${toolId}: "${question}" (${options.length} options)`);
        const result = await sock.sendMessage(recipientJid, pollMessage);
        console.log(`[WhatsApp] Poll sent: ${result?.key?.id}`);
        return result;
    }

    /**
     * Revoke (Delete) a status from WhatsApp
     */
    async revokeStatus(toolId, messageKey) {
        const sock = this.connections.get(toolId);
        if (!sock) throw new Error('WhatsApp non connecté');

        // If messageKey is passed as a JSON string from DB, parse it
        const key = typeof messageKey === 'string' ? JSON.parse(messageKey) : messageKey;

        // To delete a status, we send a protocol message with type 'REVOKE'
        return await sock.sendMessage('status@broadcast', { delete: key });
    }
    /**
     * Envoie un message externe (outbound) à partir d'un agent et d'un numéro de téléphone
     */
    async sendExternalMessage(agentId, phone, text) {
        try {
            const agent = await db.get('SELECT tool_id FROM agents WHERE id = ?', agentId);
            if (!agent || !agent.tool_id) {
                throw new Error(`Agent ${agentId} non trouvé ou non lié à un outil WhatsApp`);
            }

            const sock = this.connections.get(agent.tool_id);
            if (!sock) {
                throw new Error(`Socket WhatsApp non trouvé pour l'outil ${agent.tool_id}`);
            }

            // Normaliser le numéro JID
            const jid = phone.includes('@s.whatsapp.net') ? phone : `${phone.replace(/\+/g, '').replace(/\s/g, '')}@s.whatsapp.net`;
            
            await sock.sendPresenceUpdate('composing', jid);
            await new Promise(r => setTimeout(r, 2000));
            await sock.sendMessage(jid, { text });
            await sock.sendPresenceUpdate('paused', jid);

            return true;
        } catch (error) {
            console.error('[WhatsApp] sendExternalMessage error:', error.message);
            throw error;
        }
    }

    async sendOfficialMessage(toolId, recipientJid, content, options = {}) {
        try {
            const tool = await db.get('SELECT * FROM tools WHERE id = ?', toolId);
            if (!tool) throw new Error('Tool not found');
            const config = tool.config ? JSON.parse(tool.config) : {};
            const { phoneNumberId, accessToken } = config;
            if (!phoneNumberId || !accessToken) {
                throw new Error('Official API credentials not configured');
            }

            // 1. Credit check
            const agent = await db.get('SELECT user_id FROM agents WHERE tool_id = ?', toolId);
            let userId = agent?.user_id;
            if (!userId) {
                userId = tool?.user_id;
            }

            if (userId) {
                const hasCredits = await hasEnoughCredits(userId, 'whatsapp_message_sent');
                if (!hasCredits) {
                    console.warn(`[WhatsApp Official API] Blocked outgoing message to ${recipientJid} (User ${userId}): Insufficient credits`);
                    throw new Error('Crédits insuffisants pour envoyer un message WhatsApp');
                }
            }

            // 2. Anti-Ban delay (if not disabled by options)
            if (!options?.noDelay) {
                const delay = Math.floor(Math.random() * 2000) + 1000; // 1-3 seconds
                console.log(`[WhatsApp Official API] Adding anti-ban jitter: ${delay}ms`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }

            const to = recipientJid.split('@')[0].replace(/\D/g, '');

            let payload = {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: to
            };

            if (content.text) {
                payload.type = 'text';
                payload.text = { body: content.text };
            } else {
                let mediaType = null;
                let mediaData = null;
                let caption = content.caption || undefined;

                if (content.image) {
                    mediaType = 'image';
                    mediaData = content.image;
                } else if (content.video) {
                    mediaType = 'video';
                    mediaData = content.video;
                } else if (content.audio) {
                    mediaType = 'audio';
                    mediaData = content.audio;
                } else if (content.document) {
                    mediaType = 'document';
                    mediaData = content.document;
                }

                if (mediaType && mediaData) {
                    payload.type = mediaType;
                    const mediaObject = {};
                    if (caption) {
                        mediaObject.caption = caption;
                    }

                    let isBuffer = Buffer.isBuffer(mediaData);
                    let urlStr = null;
                    if (!isBuffer && typeof mediaData === 'object' && mediaData !== null) {
                        if (Buffer.isBuffer(mediaData.image || mediaData.video || mediaData.audio || mediaData.document)) {
                            mediaData = mediaData.image || mediaData.video || mediaData.audio || mediaData.document;
                            isBuffer = true;
                        } else if (mediaData.url) {
                            urlStr = mediaData.url;
                        }
                    } else if (typeof mediaData === 'string') {
                        urlStr = mediaData;
                    }

                    if (isBuffer) {
                        const mimeType = content.mimetype || (mediaType === 'audio' ? 'audio/ogg' : mediaType === 'image' ? 'image/jpeg' : mediaType === 'video' ? 'video/mp4' : 'application/octet-stream');
                        const mediaId = await this.uploadOfficialMedia(config, mediaData, mimeType);
                        mediaObject.id = mediaId;
                    } else if (urlStr && urlStr.startsWith('http')) {
                        mediaObject.link = urlStr;
                    } else if (urlStr) {
                        try {
                            const fileBuffer = readFileSync(urlStr);
                            const mimeType = content.mimetype || (mediaType === 'audio' ? 'audio/ogg' : mediaType === 'image' ? 'image/jpeg' : mediaType === 'video' ? 'video/mp4' : 'application/octet-stream');
                            const mediaId = await this.uploadOfficialMedia(config, fileBuffer, mimeType);
                            mediaObject.id = mediaId;
                        } catch (err) {
                            console.error('[WhatsApp Official API] Failed to read or upload local file:', err);
                            throw err;
                        }
                    } else {
                        throw new Error('Unsupported media format');
                    }

                    payload[mediaType] = mediaObject;
                } else {
                    throw new Error('Unsupported message content format');
                }
            }

            const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
            const response = await axios.post(url, payload, {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            });

            const messageId = response.data?.messages?.[0]?.id;
            console.log(`[WhatsApp Official API] Message sent successfully to ${to}, ID: ${messageId}`);

            // 3. Deduct credits asynchronously
            if (messageId && userId) {
                deductCredits(userId, 'whatsapp_message_sent', 1, {
                    whatsapp_id: messageId,
                    jid: recipientJid,
                    type: content.text ? 'text' : (content.image ? 'image' : 'media')
                }).catch(err => console.error('[WhatsApp Official API] Deducting credit error:', err));
            }

            return {
                key: {
                    id: messageId,
                    fromMe: true,
                    remoteJid: recipientJid
                },
                message: content
            };
        } catch (error) {
            console.error('[WhatsApp Official API] sendOfficialMessage error:', error.response?.data || error.message);
            throw error;
        }
    }

    async uploadOfficialMedia(config, buffer, mimeType, filename = 'file') {
        const { phoneNumberId, accessToken } = config;
        const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/media`;
        
        const formData = new FormData();
        const blob = new Blob([buffer], { type: mimeType });
        formData.append('file', blob, filename);
        formData.append('messaging_product', 'whatsapp');

        const response = await axios.post(url, formData, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
            }
        });
        
        return response.data.id;
    }

    async downloadOfficialMedia(mediaId, accessToken) {
        try {
            const urlInfo = `https://graph.facebook.com/v21.0/${mediaId}`;
            const resInfo = await axios.get(urlInfo, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            const mediaUrl = resInfo.data?.url;
            if (!mediaUrl) throw new Error('Media URL not found');
            
            const resBinary = await axios.get(mediaUrl, {
                headers: { 'Authorization': `Bearer ${accessToken}` },
                responseType: 'arraybuffer'
            });
            return Buffer.from(resBinary.data);
        } catch (error) {
            console.error('[WhatsApp Official API] downloadOfficialMedia error:', error.response?.data || error.message);
            throw error;
        }
    }

    async handleOfficialIncomingMessage(tool, msg, contactNames = {}) {
        try {
            const toolId = tool.id;
            const config = tool.config ? JSON.parse(tool.config) : {};
            const { accessToken } = config;
            if (!accessToken) {
                console.warn(`[WhatsApp Official API] No access token for tool: ${toolId}`);
                return;
            }

            const from = msg.from;
            const messageId = msg.id;
            const timestamp = parseInt(msg.timestamp);
            const type = msg.type;
            
            const remoteJid = `${from}@s.whatsapp.net`;
            const pushName = contactNames[from] || from;

            const simulatedMessage = {
                isOfficial: true,
                accessToken: accessToken,
                key: {
                    remoteJid: remoteJid,
                    fromMe: false,
                    id: messageId
                },
                pushName: pushName,
                messageTimestamp: timestamp,
                message: {}
            };

            if (type === 'text') {
                simulatedMessage.message = {
                    conversation: msg.text?.body || ''
                };
            } else if (type === 'image') {
                simulatedMessage.message = {
                    imageMessage: {
                        caption: msg.image?.caption || '',
                        mimetype: msg.image?.mime_type,
                        url: msg.image?.id
                    }
                };
            } else if (type === 'video') {
                simulatedMessage.message = {
                    videoMessage: {
                        caption: msg.video?.caption || '',
                        mimetype: msg.video?.mime_type,
                        url: msg.video?.id
                    }
                };
            } else if (type === 'audio') {
                simulatedMessage.message = {
                    audioMessage: {
                        mimetype: msg.audio?.mime_type,
                        url: msg.audio?.id
                    }
                };
            } else if (type === 'document') {
                simulatedMessage.message = {
                    documentMessage: {
                        caption: msg.document?.caption || '',
                        mimetype: msg.document?.mime_type,
                        url: msg.document?.id
                    }
                };
            } else if (type === 'location') {
                simulatedMessage.message = {
                    locationMessage: {
                        degreesLatitude: msg.location?.latitude,
                        degreesLongitude: msg.location?.longitude,
                        name: msg.location?.name
                    }
                };
            } else if (type === 'button') {
                simulatedMessage.message = {
                    buttonsResponseMessage: {
                        selectedButtonId: msg.button?.payload
                    }
                };
            } else if (type === 'interactive') {
                const interactiveType = msg.interactive?.type;
                if (interactiveType === 'button_reply') {
                    simulatedMessage.message = {
                        buttonsResponseMessage: {
                            selectedButtonId: msg.interactive?.button_reply?.id
                        }
                    };
                } else if (interactiveType === 'list_reply') {
                    simulatedMessage.message = {
                        listResponseMessage: {
                            singleSelectReply: {
                                selectedRowId: msg.interactive?.list_reply?.id
                            }
                        }
                    };
                }
            } else {
                simulatedMessage.message = {
                    conversation: `[Message: ${type}]`
                };
            }

            if (msg.context?.id) {
                simulatedMessage.message.extendedTextMessage = {
                    text: msg.text?.body || '',
                    contextInfo: {
                        stanzaId: msg.context.id,
                        participant: `${msg.context.from}@s.whatsapp.net`,
                        quotedMessage: {
                            conversation: '[Quoted Message]'
                        }
                    }
                };
            }

            console.log(`[WhatsApp Official API] Simulating Baileys message for incoming message ID: ${messageId}`);
            
            const sock = this.connections.get(toolId);
            await this.handleIncomingMessage(toolId, sock, simulatedMessage, 'notify');
        } catch (error) {
            console.error('[WhatsApp Official API] handleOfficialIncomingMessage error:', error);
        }
    }

    async handleOfficialMessageStatus(tool, status) {
        try {
            const message = await db.get("SELECT * FROM messages WHERE whatsapp_id = ?", status.id);
            if (message) {
                await db.run("UPDATE messages SET status = ? WHERE id = ?", status.status, message.id);
                
                const agent = await db.get("SELECT user_id FROM conversations c JOIN agents a ON c.agent_id = a.id WHERE c.id = ?", message.conversation_id);
                if (agent?.user_id) {
                    void notifyConversationUpdate(message.conversation_id, {
                        ...message,
                        status: status.status
                    }, agent.user_id);
                }
            }

            const recipient = await db.get("SELECT * FROM campaign_recipients WHERE whatsapp_message_id = ?", status.id);
            if (recipient) {
                let recipientStatus = 'sent';
                if (status.status === 'delivered') recipientStatus = 'delivered';
                else if (status.status === 'read') recipientStatus = 'read';
                else if (status.status === 'failed') recipientStatus = 'failed';
                
                await db.run(
                    "UPDATE campaign_recipients SET status = ?, error_message = ? WHERE id = ?", 
                    recipientStatus, 
                    status.errors ? JSON.stringify(status.errors) : null,
                    recipient.id
                );
            }
        } catch (error) {
            console.error('[WhatsApp Official API] handleOfficialMessageStatus error:', error);
        }
    }
}

export const whatsappManager = new WhatsAppManager();

// Initialize workflow executor with WhatsApp manager reference
workflowExecutor.setWhatsAppManager(whatsappManager);

/**
 * Job that finds and runs scheduled statuses.
 * Reads whatsapp_statuses table for 'scheduled' status where scheduled_at <= now
 */
export async function runStatusSchedulerJob() {
    try {
        const scheduledStatuses = await db.all(`
            SELECT ws.*, a.tool_id, a.user_id 
            FROM whatsapp_statuses ws
            JOIN agents a ON ws.agent_id = a.id
            WHERE ws.status = 'scheduled' 
            AND ws.scheduled_at <= CURRENT_TIMESTAMP
        `);

        if (!scheduledStatuses || scheduledStatuses.length === 0) {
            return;
        }

        console.log(`[StatusScheduler] Found ${scheduledStatuses.length} status(es) to process`);

        for (const statusRow of scheduledStatuses) {
            if (!statusRow.tool_id) {
                await db.run('UPDATE whatsapp_statuses SET status = ? WHERE id = ?', 'failed', statusRow.id);
                continue;
            }

            try {
                let mediaUrl = statusRow.type === 'text' ? undefined : statusRow.content;
                
                // If it's a product type, we need to resolve the image URL from the products table
                if (statusRow.type === 'product' && statusRow.content) {
                    const product = await db.get('SELECT image_url FROM products WHERE id = ?', statusRow.content);
                    if (product && product.image_url) {
                        mediaUrl = product.image_url;
                    }
                }

                try {
                    // Small jitter to avoid anti-ban (1-3 seconds)
                    await new Promise(r => setTimeout(r, 1000 + Math.random() * 2000));

                    // The sendStatus method handles media resolution (Buffer, etc.) and broadcast options
                    const result = await whatsappManager.sendStatus(statusRow.tool_id, {
                        type: statusRow.type,
                        text: statusRow.type === 'text' ? statusRow.content : undefined,
                        backgroundColor: statusRow.background_color,
                        font: statusRow.font,
                        mediaUrl: mediaUrl,
                        caption: statusRow.caption,
                        mimeType: statusRow.mime_type || (statusRow.type === 'product' ? 'image/jpeg' : undefined),
                        statusId: statusRow.id
                    });

                    if (!result) {
                        await db.run('UPDATE whatsapp_statuses SET status = ? WHERE id = ?', 'failed', statusRow.id);
                        if (statusRow.user_id) {
                            await notificationService.notifyStatusFailure(statusRow.user_id, statusRow.type, 'Média manquant ou inaccessible');
                        }
                        continue;
                    }

                    // Success logic below...
                } catch (sendErr) {
                    console.error(`[StatusScheduler] Send failed for ${statusRow.id}:`, sendErr.message);
                    await db.run('UPDATE whatsapp_statuses SET status = ? WHERE id = ?', 'failed', statusRow.id);
                    if (statusRow.user_id) {
                        await notificationService.notifyStatusFailure(statusRow.user_id, statusRow.type, sendErr.message);
                    }
                    continue;
                }

                try {
                    const isRecurrent = (statusRow.recurrence_interval || 0) > 0;
                    const nextStatus = isRecurrent ? 'scheduled' : 'sent';
                    
                    let nextScheduledAt = null;
                    if (isRecurrent) {
                        const currentScheduled = new Date(statusRow.scheduled_at || Date.now());
                        nextScheduledAt = new Date(currentScheduled);
                        nextScheduledAt.setDate(nextScheduledAt.getDate() + statusRow.recurrence_interval);
                    }

                    await db.run(
                        'UPDATE whatsapp_statuses SET status = ?, whatsapp_message_id = ?, whatsapp_message_key = ?, last_sent_at = CURRENT_TIMESTAMP, scheduled_at = ? WHERE id = ?', 
                        nextStatus, 
                        result.messageId || null, 
                        result.key ? JSON.stringify(result.key) : null, 
                        nextScheduledAt ? nextScheduledAt.toISOString() : statusRow.scheduled_at,
                        statusRow.id
                    );
                } catch (dbErr) {
                    console.error(`[StatusScheduler] DB Update failed for ${statusRow.id}:`, dbErr.message);
                }
            } catch (error) {
                console.error(`[StatusScheduler] Failed to send status ${statusRow.id}:`, error);
                // If it's recurrent, we might want to try again later at the next interval instead of failing forever
                const isRecurrent = (statusRow.recurrence_interval || 0) > 0;
                if (isRecurrent) {
                    const currentScheduled = new Date(statusRow.scheduled_at || Date.now());
                    const nextScheduledAt = new Date(currentScheduled);
                    nextScheduledAt.setDate(nextScheduledAt.getDate() + statusRow.recurrence_interval);
                    await db.run('UPDATE whatsapp_statuses SET scheduled_at = ?, last_sent_at = CURRENT_TIMESTAMP WHERE id = ?', nextScheduledAt.toISOString(), statusRow.id);
                } else {
                    await db.run('UPDATE whatsapp_statuses SET status = ? WHERE id = ?', 'failed', statusRow.id);
                }
            }
        }
    } catch (error) {
        console.error('[StatusScheduler] Database error:', error);
    }
}

export default whatsappManager;
