// Global Configuration — every value comes from .env through the generated config.js.
// Never hardcode endpoints here: edit .env, then run `npm run build`.
const APP_CONFIG = window.__APP_CONFIG__ || {};

// Optional fallback; the Settings tab of the Google Sheet is the source of truth.
const FALLBACK_PHONE = APP_CONFIG.RESTAURANT_PHONE || '';

const API_URL = APP_CONFIG.API_URL || '';
const REGISTER_ORDER_URL = APP_CONFIG.REGISTER_ORDER_URL || '';
const BANNERS_API_URL = APP_CONFIG.BANNERS_API_URL || '';
const BRANCHES_API_URL = APP_CONFIG.BRANCHES_API_URL || '';
const SOCIAL_API_URL = APP_CONFIG.SOCIAL_API_URL || '';
const STATUS_API_URL = APP_CONFIG.STATUS_API_URL || '';
const SETTINGS_API_URL = APP_CONFIG.SETTINGS_API_URL || '';

// Local branded placeholder used when a product/banner image is missing
const FALLBACK_IMAGE = './assets/placeholder.png';

if (!API_URL) {
    console.error(
        '[config] config.js is missing or empty.\n' +
        'Copy .env.example to .env, fill in SHEET_ID, then run: npm run build'
    );
}

// Live phone numbers — the Settings tab overrides the .env fallback.
let callPhone = FALLBACK_PHONE;
let whatsappPhone = FALLBACK_PHONE;

/** Strips +, spaces and dashes so the number works in tel: and wa.me links. */
function normalizePhone(value) {
    return String(value || '').replace(/[^\d]/g, '').replace(/^00/, '');
}

/**
 * Applies the restaurant phone (calls) and WhatsApp number (orders) to the UI.
 * Both come from Settings (falling back to the .env value).
 */
function applyPhoneNumbers(call, whatsapp) {
    callPhone = normalizePhone(call);
    whatsappPhone = normalizePhone(whatsapp) || callPhone;

    document.querySelectorAll('#header-call-btn, #order-call-btn').forEach((el) => {
        if (callPhone) {
            el.setAttribute('href', `tel:${callPhone}`);
            el.style.display = '';
        } else {
            el.style.display = 'none';
        }
    });
}

// Initial paint uses the .env fallback; fetchSettings() replaces it when the sheet loads.
applyPhoneNumbers(FALLBACK_PHONE, FALLBACK_PHONE);

// ── PWA: service worker + install prompt ─────────────────────────────────
const INSTALL_DISMISS_KEY = 'sofrabity_install_dismissed_at';
const INSTALL_DISMISS_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let deferredInstallPrompt = null;

function isPwaInstalled() {
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.navigator.standalone === true
    );
}

function installBannerDismissed() {
    try {
        const at = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || 0);
        return at > 0 && Date.now() - at < INSTALL_DISMISS_MS;
    } catch (_) {
        return false;
    }
}

function dismissInstallBanner(remember = true) {
    const banner = document.getElementById('install-banner');
    if (banner) banner.hidden = true;

    if (remember) {
        try {
            localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
        } catch (_) {
            /* storage blocked — hide for this session only */
        }
    }
}

/**
 * mode = 'prompt' (beforeinstallprompt available) | 'ios' (manual instructions)
 */
function showInstallBanner(mode) {
    if (isPwaInstalled() || installBannerDismissed()) return;

    const banner = document.getElementById('install-banner');
    if (!banner) return;

    const text = document.getElementById('install-banner-text');
    const btn = document.getElementById('install-banner-btn');

    if (mode === 'ios') {
        if (text) text.textContent = 'للتثبيت على iPhone: اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».';
        if (btn) btn.textContent = 'حسناً';
    } else {
        if (text) text.textContent = 'افتح المنيو بسرعة من شاشتك الرئيسية بدون متصفح.';
        if (btn) btn.textContent = 'تثبيت';
    }

    banner.dataset.mode = mode;
    banner.hidden = false;
}

async function handleInstallClick() {
    const banner = document.getElementById('install-banner');
    const mode = banner ? banner.dataset.mode : '';

    // iOS has no programmatic prompt — just acknowledge the instructions.
    if (mode !== 'prompt' || !deferredInstallPrompt) {
        dismissInstallBanner();
        return;
    }

    deferredInstallPrompt.prompt();

    try {
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') dismissInstallBanner(false);
    } catch (_) {
        /* the prompt was already used */
    }

    deferredInstallPrompt = null;
}

function setupInstallPrompt() {
    const banner = document.getElementById('install-banner');
    if (!banner) return;

    const closeBtn = document.getElementById('install-banner-close');
    const installBtn = document.getElementById('install-banner-btn');

    if (closeBtn) closeBtn.addEventListener('click', () => dismissInstallBanner());
    if (installBtn) installBtn.addEventListener('click', handleInstallClick);

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        dismissInstallBanner(false);
    });

    if (isPwaInstalled() || installBannerDismissed()) return;

    // iOS never fires beforeinstallprompt — show manual steps instead.
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (isIOS && !deferredInstallPrompt) {
        window.setTimeout(() => {
            if (!deferredInstallPrompt) showInstallBanner('ios');
        }, 3000);
    }
}

// Fired by Chrome/Edge/Android before the app can be installed.
window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    showInstallBanner('prompt');
});

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    const register = () => navigator.serviceWorker.register('./sw.js').catch(() => { });

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
}

// Maps Arabic status values (entered by staff in Google Sheet) to step index + visual config
const STATUS_CONFIG = {
    'قيد الانتظار': { step: 0, color: '#f59e0b', desc: 'تم استلام طلبك وجاري المراجعة' },
    'جاري التحضير': { step: 1, color: '#3b82f6', desc: 'طلبك في المطبخ الآن' },
    'جاهز للاستلام': { step: 2, color: '#10b981', desc: 'طلبك جاهز، يمكنك استلامه الآن' },
    'في الطريق': { step: 2, color: '#3b82f6', desc: 'طلبك في طريقه إليك' },
    'تم التسليم': { step: 3, color: '#10b981', desc: 'تم تسليم طلبك بنجاح' },
    'ملغي': { step: -1, color: '#ef4444', desc: 'تم إلغاء طلبك. يرجى التواصل معنا لمزيد من المعلومات' },
};

// Step labels shown in the visual progress tracker
const STATUS_STEPS_LABELS = [
    'تم استلام الطلب',
    'جاري التحضير',
    'جاهز للاستلام',
    'تم التسليم',
];

// Parses "صغير:25,وسط:35,كبير:45" → [{name, price}, ...]
function parseVariants(str) {
    if (!str || !String(str).trim()) return [];
    return String(str).trim().split(',').map(v => {
        const parts = v.trim().split(':');
        if (parts.length < 2) return null;
        const name = parts[0].trim();
        const price = parseFloat(parts[1].trim());
        return (name && !isNaN(price)) ? { name, price } : null;
    }).filter(Boolean);
}

function generateOrderId() {
    return '#' + Math.floor(1000 + Math.random() * 9000);
}

function isFavorite(name) {
    return favorites.includes(name);
}

function toggleFavorite(name, btn) {
    const idx = favorites.indexOf(name);
    if (idx > -1) {
        favorites.splice(idx, 1);
    } else {
        favorites.push(name);
    }
    localStorage.setItem('qr_menu_favorites', JSON.stringify(favorites));
    if (btn) btn.classList.toggle('card-fav-btn--active', isFavorite(name));
    updateFavBadge();
    if (navigator.vibrate) navigator.vibrate(30);
}

function updateFavBadge() {
    const badge = document.getElementById('nav-fav-badge');
    if (!badge) return;
    if (favorites.length > 0) {
        badge.textContent = favorites.length;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

function registerOrderInSheet(orderId, customerName, phone, items, total, type, customerNotes) {
    if (!REGISTER_ORDER_URL) return;

    const itemNotes = items
        .filter(i => i.notes)
        .map(i => `${i.name}: ${i.notes}`)
        .join(' | ');
    const allNotes = [itemNotes, customerNotes].filter(Boolean).join(' | ');

    const params = new URLSearchParams({
        orderId,
        name:          customerName  || '',
        phone:         phone         || '',
        items:         items.map(i => `${i.quantity}x ${i.name}`).join(', '),
        total:         total,
        type:          type          || 'whatsapp',
        customerNotes: allNotes
    });
    fetch(`${REGISTER_ORDER_URL}?${params}`, { mode: 'no-cors' }).catch(() => {});
}

// State variables to manage data and UI
let menuData = [];
let filteredData = []; // Store current filtered data for modal lookup
let categories = ['الكل'];
let activeCategory = 'الكل';
let searchQuery = '';
let hasBanners = false; // Tracks if promotional banners exist and are fetched
let branches = []; // Fetched from Branches sheet tab
let cart = JSON.parse(localStorage.getItem('qr_menu_cart')) || []; // LocalStorage cart state
let favorites = JSON.parse(localStorage.getItem('qr_menu_favorites')) || [];

// DOM Elements
const menuContainer = document.getElementById('menu-container');
const categoryNav = document.getElementById('category-nav');
const searchInput = document.getElementById('search-input');

const SOCIAL_ICONS = {
    instagram: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z"/></svg>`,
    facebook:  `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>`,
    tiktok:    `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z"/></svg>`,
    x:         `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.737-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/></svg>`,
    snapchat:  `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.017 0C8.396 0 5.042 1.67 2.898 4.42c-.43.565-.808 1.17-1.123 1.808C.65 7.54.218 8.975.042 10.479c-.028.24-.042.482-.042.724 0 .24.014.48.042.72.176 1.504.608 2.94 1.733 4.251.315.638.693 1.243 1.123 1.808 2.144 2.75 5.498 4.42 9.119 4.42 3.62 0 6.974-1.67 9.118-4.42.43-.565.808-1.17 1.123-1.808 1.125-1.311 1.557-2.747 1.733-4.251.028-.24.042-.48.042-.72 0-.242-.014-.484-.042-.724-.176-1.504-.608-2.939-1.733-4.25-.315-.638-.693-1.243-1.123-1.808C18.991 1.67 15.637 0 12.017 0zm5.568 15.448c-.077.108-.198.165-.325.148-.47-.063-.92-.198-1.348-.396-.28-.13-.574-.207-.876-.207-.178 0-.355.024-.527.07-.42.115-.795.33-1.107.618-.56.509-1.28.795-2.04.795-.76 0-1.48-.286-2.04-.795-.312-.288-.687-.503-1.107-.618-.172-.046-.35-.07-.527-.07-.302 0-.596.077-.876.207-.428.198-.878.333-1.348.396-.127.017-.248-.04-.325-.148-.077-.108-.08-.25-.007-.36.49-.755.813-1.613.944-2.51.013-.087.013-.175 0-.261-.013-.087-.013-.175 0-.261.014-.09.013-.18 0-.27-.131-.897-.454-1.755-.944-2.51-.073-.11-.07-.252.007-.36.077-.108.198-.165.325-.148.47.063.92.198 1.348.396.28.13.574.207.876.207.178 0 .355-.024.527-.07.42-.115.795-.33 1.107-.618C11.288 8.21 12.008 7.924 12.767 7.924c.76 0 1.48.286 2.04.795.312.288.687.503 1.107.618.172.046.35.07.527.07.302 0 .596-.077.876-.207.428-.198.878-.333 1.348-.396.127-.017.248.04.325.148.077.108.08.25.007.36-.49.755-.813 1.613-.944 2.51-.013.09-.013.18 0 .27-.013.086-.013.174 0 .261-.013.086-.013.174 0 .261.131.897.454 1.755.944 2.51.073.11.07.252-.007.36z"/></svg>`,
    youtube:   `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`,
};

async function renderSocialLinks() {
    const container = document.getElementById('social-links-row');
    if (!container) return;

    // Fetch social links from the "Social" sheet tab
    let linksMap = {};
    try {
        const res = await fetch(SOCIAL_API_URL);
        if (res.ok) {
            const rows = await res.json();
            // Expected columns: Platform | URL
            rows.forEach(row => {
                const platform = (row.Platform || row.platform || '').toLowerCase().trim();
                const url = (row.URL || row.url || row.Link || row.link || '').trim();
                if (platform && url) linksMap[platform] = url;
            });
        }
    } catch (_) {
        // Sheet unavailable — no icons shown
    }

    const items = Object.entries(SOCIAL_ICONS)
        .filter(([platform]) => linksMap[platform])
        .map(([platform, icon]) => `
            <a href="${linksMap[platform]}" target="_blank" rel="noopener noreferrer"
               class="social-link-btn" aria-label="${platform}" title="${platform}">
                ${icon}
            </a>`);

    if (items.length === 0) {
        container.style.display = 'none';
        return;
    }
    container.style.display = '';
    container.innerHTML = items.join('');
}

function trackEvent(name, params = {}) {
    if (typeof gtag === 'function') gtag('event', name, params);
}

function syncBodyPadding() {
    const header = document.querySelector('.app-header');
    if (header) {
        document.body.style.paddingTop = header.offsetHeight + 'px';
    }
}

/**
 * Initializes the application by fetching data and setting up UI/Events
 */
async function init() {
    setupInstallPrompt();
    registerServiceWorker();

    await Promise.all([renderSocialLinks(), fetchSettings()]);
    syncBodyPadding();
    window.addEventListener('resize', syncBodyPadding);

    try {
        await fetchMenuData();
        extractCategories();
        renderCategories();
        syncBodyPadding();
        renderMenu();
        setupSearch();
        setupModalEvents();
        setupBackToTop();
        setupBottomNav(); // Setup bottom navigation
        updateCartUI();   // Verify state on load
        updateFavBadge();
    } catch (error) {
        // Silently handle errors in production
        menuContainer.innerHTML = '<div class="empty-state"><h3 class="empty-state-title">فشل تحميل البيانات</h3><p class="empty-state-desc">يرجى المحاولة مرة أخرى لاحقاً</p></div>';
    }

    // Fetch banners and branches asynchronously
    fetchAndRenderBanners();
    fetchBranches();
}

/**
 * Fetches menu data from the Google Sheet API
 */
async function fetchMenuData() {
    const response = await fetch(API_URL);
    if (!response.ok) {
        throw new Error('Network response was not ok');
    }
    const rawData = await response.json();

    // Normalize keys to lowercase and trim spaces to prevent case-sensitivity issues from Google Sheets
    menuData = rawData.map(item => {
        const normalizedItem = {};
        for (const key in item) {
            normalizedItem[key.toLowerCase().trim()] = item[key];
        }
        // Normalize specific variation for intelligent upselling parsing seamlessly
        normalizedItem.suggested = String(normalizedItem.suggesteditems || normalizedItem.suggested || normalizedItem.suggested_items || '').trim();
        return normalizedItem;
    });
}


/**
 * Fetches branch list from the Branches sheet tab
 */
async function fetchBranches() {
    try {
        const response = await fetch(BRANCHES_API_URL);
        if (!response.ok) return;
        const raw = await response.json();
        branches = raw.map(item => {
            const normalized = {};
            for (const key in item) {
                normalized[key.toLowerCase().trim()] = item[key];
            }
            return normalized;
        }).filter(b => {
            const name = b.name || b['اسم الفرع'] || b.branch_name || b.branch || '';
            const phone = b.phone || b['رقم التليفون'] || b.telephone || b.mobile || b.tel || '';
            return String(name).trim() && String(phone).trim();
        });
    } catch (e) {
        branches = [];
    }
}

function getBranchName(b) {
    return String(b.name || b['اسم الفرع'] || b.branch_name || b.branch || '').trim();
}

function getBranchPhone(b) {
    return String(b.phone || b['رقم التليفون'] || b.telephone || b.mobile || b.tel || '').trim();
}

/**
 * Reads key/value settings from the "Settings" sheet tab.
 * Supported keys: MapURL, Phone, WhatsApp.
 */
async function fetchSettings() {
    if (!SETTINGS_API_URL) return;

    try {
        const response = await fetch(SETTINGS_API_URL, { cache: 'no-store' });
        if (!response.ok) return;

        const rows = await response.json();
        if (!Array.isArray(rows)) return; // tab missing → opensheet returns an error object

        const settings = {};
        rows.forEach(row => {
            const key = String(row.Key || row.key || row['المفتاح'] || '').trim().toLowerCase();
            const value = String(row.Value || row.value || row['القيمة'] || '').trim();
            if (key) settings[key] = value;
        });

        const mapUrl = settings.mapurl
            || settings.mapsurl
            || settings['googlemapsurl']
            || settings.map
            || settings.location
            || '';

        const phone = settings.phone
            || settings.restaurantphone
            || settings['restaurant_phone']
            || settings['تليفون']
            || settings['رقم التليفون']
            || '';

        const whatsapp = settings.whatsapp
            || settings.whatsappnumber
            || settings['whatsapp_number']
            || settings.orderphone
            || settings['order_phone']
            || settings['رقم الواتساب']
            || '';

        applyMapUrl(mapUrl);
        applyPhoneNumbers(phone || FALLBACK_PHONE, whatsapp || phone || FALLBACK_PHONE);
    } catch (_) {
        // Sheet unavailable — keep the .env fallback and hide the map button
    }
}

function applyMapUrl(url) {
    const btn = document.getElementById('header-map-btn');
    if (!btn) return;

    if (!url) {
        btn.style.display = 'none';
        return;
    }

    btn.href = url;
    btn.style.display = '';
    btn.title = 'الموقع على الخريطة';
}

/**
 * Back to top button logic
 */
function setupBackToTop() {
    const btn = document.getElementById('back-to-top');
    if (!btn) return;

    window.addEventListener('scroll', () => {
        if (window.scrollY > 400) {
            btn.classList.add('is-visible');
        } else {
            btn.classList.remove('is-visible');
        }
    }, { passive: true });

    btn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

/**
 * Extracts unique categories from the fetched data
 */
function extractCategories() {
    const uniqueCategories = new Set(
        menuData
            .map(item => item.category ? String(item.category).trim() : '')
            .filter(category => category !== '')
    );
    categories = ['الكل', ...Array.from(uniqueCategories)];
}

/**
 * Renders the category filter buttons dynamically
 */
function renderCategories() {
    categoryNav.innerHTML = '';

    categories.forEach(category => {
        const btn = document.createElement('button');
        btn.textContent = category;

        // Use semantic CSS classes instead of Tailwind utility chains
        btn.className = 'cat-btn';

        if (category === activeCategory) {
            btn.classList.add('cat-btn--active');
        } else {
            btn.classList.add('cat-btn--inactive');
        }

        btn.addEventListener('click', () => {
            activeCategory = category;
            trackEvent('select_category', { category_name: category });
            renderCategories();
            renderMenu();

            if (activeCategory === 'الكل') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                const menuEl = document.getElementById('menu-container');
                if (menuEl) {
                    const header = document.querySelector('.app-header');
                    const navOffset = (header ? header.offsetHeight : 0) + 16;
                    const elementPosition = menuEl.getBoundingClientRect().top + window.scrollY;
                    window.scrollTo({
                        top: elementPosition - navOffset,
                        behavior: 'smooth'
                    });
                }
            }
        });

        categoryNav.appendChild(btn);
    });
}


/**
 * Sets up the event listener for the real-time search input
 */
function setupSearch() {
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value.toLowerCase().trim();
            renderMenu();
        });
    }
}

/**
 * Filters and renders the menu items based on selected category and search query
 */
function renderMenu() {
    // 0. Manage Banner Visibility
    const bannersSection = document.getElementById('banners-section');
    if (bannersSection) {
        if (hasBanners && activeCategory === 'الكل' && !searchQuery) {
            bannersSection.classList.remove('hidden');
        } else {
            bannersSection.classList.add('hidden');
        }
    }

    // 0a. Manage Menu Title Section Visibility
    const menuTitleSection = document.getElementById('menu-title-section');
    if (menuTitleSection) {
        if (activeCategory === 'الكل' && !searchQuery) {
            menuTitleSection.classList.remove('hidden');
        } else {
            menuTitleSection.classList.add('hidden');
        }
    }

    // 1. Filter the data
    filteredData = menuData.filter(item => {
        const itemCat = item.category ? String(item.category).trim() : '';
        const matchesCategory = activeCategory === 'الكل' || itemCat === activeCategory;
        const matchesSearch = !searchQuery ||
            (item.name && item.name.toLowerCase().includes(searchQuery)) ||
            (item.description && item.description.toLowerCase().includes(searchQuery));

        return matchesCategory && matchesSearch;
    });

    // 2. Clear existing items
    menuContainer.innerHTML = '';

    // 3. Handle empty state
    if (filteredData.length === 0) {
        menuContainer.innerHTML = `
            <div class="empty-state">
                <h3 class="empty-state-title">لم يتم العثور على نتائج</h3>
                <p class="empty-state-desc">جرب تعديل عوامل التصفية أو البحث.</p>
            </div>
        `;
        return;
    }

    // 4. Render filtered items
    filteredData.forEach((item, index) => {
        // Inject category section header when viewing all items
        if (activeCategory === 'الكل' && !searchQuery) {
            const itemCat = item.category ? String(item.category).trim() : '';
            const prevCat = index > 0 && filteredData[index - 1].category
                ? String(filteredData[index - 1].category).trim()
                : null;
            if (itemCat !== prevCat) {
                menuContainer.insertAdjacentHTML('beforeend', `
                    <div class="category-section-header" data-category="${itemCat}">
                        <span class="category-section-title">${itemCat}</span>
                        <div class="category-section-line"></div>
                    </div>
                `);
            }
        }

        const availabilityStr = String(item.available).trim().toLowerCase();
        const isAvailable = availabilityStr !== 'غير متاح' && availabilityStr !== 'false' && availabilityStr !== 'no';
        const rawPrice = getEffectivePrice(item); // Use sale price if available
        const priceHTML = getPriceHTML(item, true); // Get formatted price HTML
        const imageUrl = item.imageurl || item.image || item.image_url || FALLBACK_IMAGE;
        const animationDelay = (index * 60) + 'ms';

        // Handle product badge
        const badgeStr = item.badge ? String(item.badge).trim().toLowerCase() : '';
        let badgeHTML = '';
        if (badgeStr === 'جديد' || badgeStr === 'new') {
            badgeHTML = '<span class="card-badge card-badge--new">جديد</span>';
        } else if (badgeStr === 'الأكثر طلباً' || badgeStr === 'popular') {
            badgeHTML = '<span class="card-badge card-badge--popular">الأكثر طلباً</span>';
        } else if (badgeStr.includes('حار') || badgeStr === 'spicy') {
            badgeHTML = '<span class="card-badge card-badge--spicy">حار 🌶️</span>';
        }

        const cardHTML = `
            <article 
                class="menu-card ${!isAvailable ? 'menu-card--unavailable' : ''}"
                style="animation: fadeIn 0.3s ease forwards; animation-delay: ${animationDelay}; opacity: 0;"
                data-index="${index}"
            >
                <!-- Image -->
                <div class="card-img-wrap">
                    <img src="${imageUrl}" loading="lazy" alt="${item.name || 'Dish'}" class="card-img" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">

                    ${badgeHTML}
                    <button class="card-fav-btn ${isFavorite(item.name) ? 'card-fav-btn--active' : ''}" data-name="${item.name}" aria-label="Add to favorites">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
                    </button>
                    ${!isAvailable ? `
                    <div class="sold-out-overlay">
                        <span class="sold-out-badge">غير متاح</span>
                    </div>
                    ` : ''}
                </div>
                
                <!-- Content -->
                <div class="card-body">
                    <div>
                        <h3 class="card-title">${item.name || 'Unnamed Dish'}</h3>
                        <p class="card-desc">${item.description || ''}</p>
                    </div>
                    
                    <div class="card-footer">
                        <div class="card-price-wrapper">${priceHTML}</div>
                        <button 
                            ${!isAvailable ? 'disabled' : ''}
                            class="card-add-btn"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                <path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clip-rule="evenodd" />
                            </svg>
                        </button>
                    </div>
                </div>
            </article>
        `;

        menuContainer.insertAdjacentHTML('beforeend', cardHTML);
    });

}

// Bootstrap application once DOM is loaded
document.addEventListener('DOMContentLoaded', init);

/**
 * Sets up modal event delegation and boundaries
 */
function setupModalEvents() {
    menuContainer.addEventListener('click', (e) => {
        // Check if favorite button was clicked
        const favBtn = e.target.closest('.card-fav-btn');
        if (favBtn) {
            e.stopPropagation();
            toggleFavorite(favBtn.dataset.name, favBtn);
            return;
        }

        // Check if add-to-cart button was clicked
        const addBtn = e.target.closest('.card-add-btn');
        if (addBtn) {
            e.stopPropagation(); // prevent modal opening
            const card = addBtn.closest('.menu-card');
            if (card) {
                const index = card.getAttribute('data-index');
                if (index !== null && filteredData[index]) {
                    const item = filteredData[index];
                    // If item has variants, open modal so user picks a size first
                    if (parseVariants(item.variants || '').length > 0) {
                        openModal(item);
                        return;
                    }
                    const rawPrice = getEffectivePrice(item);
                    addToCart(item, rawPrice, 1, addBtn);

                    // Optional visual feedback on button
                    addBtn.classList.add('added-feedback');
                    setTimeout(() => addBtn.classList.remove('added-feedback'), 300);
                }
            }
            return;
        }

        const card = e.target.closest('.menu-card');
        if (!card) return;

        const index = card.getAttribute('data-index');
        if (index !== null && filteredData[index]) {
            openModal(filteredData[index]);
        }
    });

    const modal = document.getElementById('item-modal');
    const closeBtn = document.getElementById('close-modal-btn');
    const callBtn = document.getElementById('order-call-btn');

    if (callBtn && callPhone) {
        callBtn.href = `tel:${callPhone}`;
    }

    if (modal && closeBtn) {
        closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
    }
}

/**
 * Opens the modal and injects the corresponding item's data
 */
function openModal(item) {
    trackEvent('view_item', { item_name: item.name || item.title || '' });
    const modal = document.getElementById('item-modal');
    const modalImg = document.getElementById('modal-image');
    const modalTitle = document.getElementById('modal-title');
    const modalDesc = document.getElementById('modal-desc');
    const modalPrice = document.getElementById('modal-price');
    const orderBtn = document.getElementById('order-whatsapp-btn');
    const waIcon = document.getElementById('wa-icon');
    const waText = document.getElementById('wa-text');

    // Check availability logic
    const availabilityStr = String(item.available).trim().toLowerCase();
    const isAvailable = availabilityStr !== 'غير متاح' && availabilityStr !== 'false' && availabilityStr !== 'no';
    const rawPrice = getEffectivePrice(item);
    const imageUrl = item.imageurl || item.image || item.image_url || FALLBACK_IMAGE;

    // Inject content
    modalImg.src = imageUrl;
    modalImg.onerror = function () {
        this.onerror = null;
        this.src = FALLBACK_IMAGE;
    };
    modalTitle.textContent = item.name || 'صنف غير معروف';
    modalDesc.textContent = item.description || '';

    // Variants setup — must be before the action button setup so selectedVariant is in scope
    let selectedVariant = null;
    const variants = parseVariants(item.variants || '');
    const variantsContainer = document.getElementById('modal-variants');

    if (variants.length > 0) {
        selectedVariant = variants[0];
        variantsContainer.classList.remove('hidden');
        variantsContainer.innerHTML = `
            <p class="modal-variants-label">الحجم / النوع</p>
            <div class="modal-variants-row">
                ${variants.map((v, i) => `
                    <button class="variant-btn${i === 0 ? ' variant-btn--active' : ''}" data-price="${v.price}" data-name="${v.name}">
                        <span class="variant-btn-name">${v.name}</span>
                        <span class="variant-btn-price">${v.price} ج.م</span>
                    </button>
                `).join('')}
            </div>
        `;
        modalPrice.textContent = `${variants[0].price} ج.م`;
        variantsContainer.querySelectorAll('.variant-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                variantsContainer.querySelectorAll('.variant-btn').forEach(b => b.classList.remove('variant-btn--active'));
                btn.classList.add('variant-btn--active');
                selectedVariant = { name: btn.dataset.name, price: parseFloat(btn.dataset.price) };
                modalPrice.textContent = `${selectedVariant.price} ج.م`;
            });
        });
    } else {
        selectedVariant = null;
        variantsContainer.classList.add('hidden');
        variantsContainer.innerHTML = '';
        modalPrice.innerHTML = getPriceHTML(item, false);
    }

    // Quantity Controls
    const qtyDisplay = document.getElementById('qty-display');
    const qtyMinus = document.getElementById('qty-minus');
    const qtyPlus = document.getElementById('qty-plus');
    let currentQty = 1;

    if (qtyDisplay && qtyMinus && qtyPlus) {
        qtyDisplay.textContent = currentQty;
        qtyMinus.disabled = true;

        // Create handler functions
        const handleMinus = (e) => {
            if (currentQty > 1) {
                currentQty--;
                qtyDisplay.textContent = currentQty;
                qtyMinus.disabled = currentQty === 1;
            }
        };

        const handlePlus = (e) => {
            currentQty++;
            qtyDisplay.textContent = currentQty;
            qtyMinus.disabled = false;
        };

        // Remove old listeners to prevent duplicates
        qtyMinus.removeEventListener('click', qtyMinus._minusHandler);
        qtyPlus.removeEventListener('click', qtyPlus._plusHandler);

        // Store references to handlers for future removal
        qtyMinus._minusHandler = handleMinus;
        qtyPlus._plusHandler = handlePlus;

        // Add new listeners
        qtyMinus.addEventListener('click', handleMinus);
        qtyPlus.addEventListener('click', handlePlus);
    }

    // Setup Action Button Logic
    if (!isAvailable) {
        orderBtn.disabled = true;
        waIcon.classList.add('hidden');
        waText.textContent = 'غير متاح';
        orderBtn.onclick = null;
        if (qtyMinus) qtyMinus.disabled = true;
        if (qtyPlus) qtyPlus.disabled = true;
    } else {
        orderBtn.disabled = false;
        waIcon.classList.remove('hidden');
        waText.textContent = 'أضف للطلب';

        orderBtn.onclick = (e) => {
            const effectivePrice = selectedVariant ? String(selectedVariant.price) : rawPrice;
            const variantName = selectedVariant ? selectedVariant.name : '';
            addToCart(item, effectivePrice, currentQty, e.currentTarget, variantName);
        };
    }

    // Show Modal with animation
    modal.classList.add('is-active');
    document.body.style.overflow = 'hidden';

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            modal.classList.add('is-visible');
        });
    });
}

/**
 * Closes the modal and triggers out-animation
 */
function closeModal() {
    const modal = document.getElementById('item-modal');

    modal.classList.remove('is-visible');
    document.body.style.overflow = '';

    setTimeout(() => {
        modal.classList.remove('is-active');
    }, 350);
}

/**
 * Local Storage Multi-Item Cart Logic
 */
function parsePrice(priceStr) {
    if (!priceStr) return 0;
    const match = String(priceStr).match(/[\d\.]+/);
    return match ? parseFloat(match[0]) : 0;
}

function extractCurrency(priceStr) {
    if (!priceStr) return '';
    return String(priceStr).replace(/\d+(\.\d+)?/g, '').trim();
}

/**
 * Normalizes a sheet price for display: "180.00" → "180", "12.50" → "12.5".
 * Keeps the site independent of the number format used in Google Sheets.
 */
function formatAmount(value) {
    if (value === null || value === undefined || value === '') return '';
    const num = parseFloat(value);
    return isNaN(num) ? String(value) : String(num);
}

/**
 * Calculate savings percentage between original and sale price
 */
function calculateSavings(originalPrice, salePrice) {
    const origNum = parsePrice(originalPrice);
    const saleNum = parsePrice(salePrice);
    if (origNum <= 0 || saleNum >= origNum) return 0;
    return Math.round(((origNum - saleNum) / origNum) * 100);
}

/**
 * Generate price HTML with optional sale price display
 */
function getPriceHTML(item, isMobile = false) {
    const originalPrice = item.price ? parsePrice(item.price) : 0;
    const salePrice = item.sale_price ? parsePrice(item.sale_price) : 0;
    const hasSale = salePrice > 0 && salePrice < originalPrice;

    if (hasSale) {
        const savingsPercent = calculateSavings(item.price, item.sale_price);
        if (isMobile) {
            // For card display - compact
            return `<div class="price-section"><span class="price-original">${formatAmount(item.price)}</span><span class="price-sale">${formatAmount(item.sale_price)} ج.م</span><span class="savings-badge">وفّر ${savingsPercent}%</span></div>`;
        } else {
            // For modal - expanded
            return `<div class="price-section-modal"><div><span class="price-original-modal">${formatAmount(item.price)} ج.م</span><span class="savings-text">الآن</span></div><span class="price-sale-modal">${formatAmount(item.sale_price)} ج.م</span><div class="savings-amount">توفير: ${Math.round(parsePrice(item.price) - parsePrice(item.sale_price))} ج.م (${calculateSavings(item.price, item.sale_price)}%)</div></div>`;
        }
    } else {
        // No sale - normal price
        const displayPrice = item.price ? `${formatAmount(item.price)} ج.م` : 'N/A';
        return isMobile ? displayPrice : displayPrice;
    }
}

/**
 * Get effective price (sale price if available, otherwise original)
 */
function getEffectivePrice(item) {
    const salePrice = item.sale_price ? parsePrice(item.sale_price) : 0;
    if (salePrice > 0) return formatAmount(item.sale_price);
    return formatAmount(item.price);
}

function updateCartUI(isNewAddition = false) {
    const summary = document.getElementById('cart-summary');
    const cartBadge = document.getElementById('nav-cart-badge');
    const cartIconWrap = document.querySelector('#nav-cart .nav-icon-wrapper');

    if (cart.length > 0) {
        let total = 0;
        let count = 0;
        let ccy = '';

        cart.forEach(c => {
            count += c.quantity;
            total += (c.parsedPrice * c.quantity);
            if (!ccy && c.currency) ccy = c.currency;
        });

        const ccyDisplay = ccy || 'ج.م';
        if (summary) summary.textContent = `${count} عناصر - الإجمالي: ${total} ${ccyDisplay}`;

        // Update cart count badge in Bottom Nav
        if (cartBadge) {
            cartBadge.textContent = count;
            cartBadge.classList.remove('hidden');
        }

        if (isNewAddition && cartIconWrap) {
            cartIconWrap.classList.add('is-flash');
            setTimeout(() => {
                cartIconWrap.classList.remove('is-flash');
            }, 300);
        }
    } else {
        if (cartBadge) {
            cartBadge.classList.add('hidden');
        }
    }
}

function flyToCart(sourceBtn) {
    if (!sourceBtn) return;

    let sourceImg;
    const card = sourceBtn.closest('.menu-card');
    if (card) {
        sourceImg = card.querySelector('.card-img');
    } else {
        sourceImg = document.getElementById('modal-image');
    }

    if (!sourceImg) return;

    const targetEl = document.getElementById('nav-cart-badge') || document.getElementById('nav-cart');
    if (!targetEl) return;

    const startPos = sourceImg.getBoundingClientRect();
    const targetPos = targetEl.getBoundingClientRect();

    const flyingImg = document.createElement('img');
    flyingImg.src = sourceImg.src;
    flyingImg.className = 'flying-cart-item';

    flyingImg.style.left = `${startPos.left}px`;
    flyingImg.style.top = `${startPos.top}px`;
    flyingImg.style.width = `${startPos.width}px`;
    flyingImg.style.height = `${startPos.height}px`;

    document.body.appendChild(flyingImg);

    // Forces a reflow
    flyingImg.offsetHeight;

    flyingImg.style.left = `${targetPos.left + targetPos.width / 2 - 15}px`;
    flyingImg.style.top = `${targetPos.top + targetPos.height / 2 - 15}px`;
    flyingImg.style.width = '30px';
    flyingImg.style.height = '30px';
    flyingImg.style.opacity = '0';
    flyingImg.style.transform = 'scale(0.2) rotate(360deg)';

    setTimeout(() => {
        if (flyingImg.parentNode) flyingImg.parentNode.removeChild(flyingImg);
    }, 850);
}

function addToCart(item, priceParam, qty, sourceBtn = null, variantName = '') {
    if (sourceBtn) {
        flyToCart(sourceBtn);
    }

    const effectivePrice = priceParam || getEffectivePrice(item);
    const cartName = variantName ? `${item.name} (${variantName})` : item.name;
    const existingIndex = cart.findIndex(c => c.name === cartName);
    if (existingIndex > -1) {
        cart[existingIndex].quantity += qty;
    } else {
        cart.push({
            name: cartName,
            originalPrice: variantName ? '' : formatAmount(item.price || ''),
            salePrice: variantName ? '' : (item.sale_price || ''),
            displayPrice: effectivePrice,
            parsedPrice: parsePrice(effectivePrice),
            currency: extractCurrency(effectivePrice) || '',
            quantity: qty,
            notes: ''
        });
    }

    localStorage.setItem('qr_menu_cart', JSON.stringify(cart));
    updateCartUI(true);

    // Haptic feedback on mobile
    if (navigator.vibrate) {
        navigator.vibrate(50); // Vibrate for 50ms
    }

    closeModal();
}

/**
 * Shows branch selector if branches exist, otherwise sends directly.
 */
function sendWhatsAppMessage() {
    if (cart.length === 0) return;

    if (branches.length > 0) {
        closeCartDrawer();
        openBranchSelector();
    } else {
        dispatchWhatsAppOrder(whatsappPhone);
    }
}

/**
 * Builds and sends the WhatsApp message to the given phone number.
 */
function dispatchWhatsAppOrder(phone) {
    if (cart.length === 0) return;

    const orderId = generateOrderId();
    let total = 0;
    let ccy = '';

    let msg = `*طلب جديد*\n`;
    msg += `━━━━━━━━━━━━━━━━━━\n`;
    msg += `*رقم الطلب:* ${orderId}\n\n`;

    cart.forEach(c => {
        const displayPriceStr = String(c.displayPrice);
        const priceDisplay = displayPriceStr.includes('ج.م') ? displayPriceStr : `${displayPriceStr} ج.م`;
        const origPriceStr = String(c.originalPrice);
        const origDisplay = origPriceStr.includes('ج.م') ? origPriceStr : `${origPriceStr} ج.م`;

        const priceInfo = c.salePrice ? `${priceDisplay} (وفر من ${origDisplay})` : priceDisplay;

        msg += `\n *${c.quantity}* ${c.name}\n`;
        msg += `   السعر: ${priceInfo}\n`;
        if (c.notes) msg += `   ملاحظة: ${c.notes}\n`;

        total += (c.parsedPrice * c.quantity);
        if (!ccy && c.currency) ccy = c.currency;
    });

    const cartNotes = (document.getElementById('cart-notes-input')?.value || '').trim();
    const ccyDisplay = ccy || 'ج.م';
    msg += `\n━━━━━━━━━━━━━━━━━━\n`;
    if (cartNotes) msg += `*ملاحظات:* ${cartNotes}\n`;
    msg += `*طريقة الدفع:* الدفع عند استلام الطلب\n`;
    msg += `*الإجمالي المطلوب: ${total} ${ccyDisplay}*\n\n`;

    registerOrderInSheet(orderId, '', '', cart, total, 'whatsapp', cartNotes);

    const encodedMsg = encodeURIComponent(msg);
    let sanitizedPhone = String(phone).replace(/\+/g, '').replace(/^00/, '');
    trackEvent('send_order', { value: cart.reduce((s, i) => s + i.parsedPrice * i.quantity, 0), items_count: cart.length });
    window.open(`https://wa.me/${sanitizedPhone}?text=${encodedMsg}`, '_blank');

    // Save to order history
    const orderHistory = JSON.parse(localStorage.getItem('qr_order_history')) || [];
    orderHistory.unshift({
        date: new Date().toISOString(),
        orderId: orderId,
        items: [...cart],
        total: total,
        currency: ccyDisplay
    });
    if (orderHistory.length > 10) orderHistory.pop();
    localStorage.setItem('qr_order_history', JSON.stringify(orderHistory));

    cart = [];
    localStorage.removeItem('qr_menu_cart');
    updateCartUI();
    const cartNotesEl = document.getElementById('cart-notes-input');
    if (cartNotesEl) cartNotesEl.value = '';

    closeBranchSelector();
    closeCartDrawer();
}

function openBranchSelector() {
    const drawer = document.getElementById('branch-drawer');
    const overlay = document.getElementById('branch-drawer-overlay');
    const list = document.getElementById('branch-drawer-list');
    if (!drawer || !list) return;

    list.innerHTML = '';
    branches.forEach(b => {
        const name = getBranchName(b);
        const phone = getBranchPhone(b);
        const html = `
            <button onclick="window._selectBranch('${phone}')" class="branch-btn">
                <svg class="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
                </svg>
                ${name}
            </button>
        `;
        list.insertAdjacentHTML('beforeend', html);
    });

    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
        overlay.classList.add('is-visible');
        drawer.classList.add('is-open');
    }, 10);
}

function closeBranchSelector() {
    const drawer = document.getElementById('branch-drawer');
    const overlay = document.getElementById('branch-drawer-overlay');
    if (!drawer || !overlay) return;

    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';

    setTimeout(() => overlay.classList.add('is-hidden'), 350);
}

window._selectBranch = function (phone) {
    dispatchWhatsAppOrder(phone);
};

/**
 * Drawer Interactivity & UI updates
 */
function openCartDrawer() {
    const drawer = document.getElementById('cart-drawer');
    const overlay = document.getElementById('cart-drawer-overlay');
    const list = document.getElementById('cart-drawer-list');
    const drawerTotal = document.getElementById('drawer-total-price');

    if (!drawer || !list) return;

    list.innerHTML = '';
    let total = 0;
    let ccyDisplay = 'ج.م';

    if (cart.length === 0) {
        list.innerHTML = '<div class="empty-state" style="padding:32px 0"><p class="empty-state-desc">عربة الطلبات فارغة</p></div>';
    } else {
        cart.forEach((item, index) => {
            total += item.parsedPrice * item.quantity;
            if (item.currency) ccyDisplay = item.currency;

            const displayPriceStr = String(item.displayPrice);
            const displayPrice = displayPriceStr.includes('ج.م') ? displayPriceStr : `${displayPriceStr} ج.م`;
            const priceDisplay = item.salePrice ? `<span class="cart-original-price">${item.originalPrice}</span> ${displayPrice}` : displayPrice;

            const html = `
            <div class="cart-item">
                <div class="cart-item-main">
                    <div class="cart-item-info">
                        <span class="cart-item-name">${item.name}</span>
                        <span class="cart-item-price">${priceDisplay}</span>
                    </div>
                    <div class="cart-item-controls">
                        <div class="cart-qty-wrap">
                            <button onclick="updateCartItemQty(${index}, -1)" class="cart-qty-btn">
                                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 12H4"/></svg>
                            </button>
                            <span class="cart-qty-val">${item.quantity}</span>
                            <button onclick="updateCartItemQty(${index}, 1)" class="cart-qty-btn">
                                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                            </button>
                        </div>
                        <button onclick="removeCartItem(${index})" class="cart-remove-btn">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        </button>
                    </div>
                </div>
                <textarea
                    class="cart-item-notes-input"
                    placeholder="أضف ملاحظة... (اختياري)"
                    oninput="updateCartItemNotes(${index}, this.value)"
                >${item.notes || ''}</textarea>
            </div>`;
            list.insertAdjacentHTML('beforeend', html);
        });
    }

    drawerTotal.textContent = `${total} ${ccyDisplay}`;

    // Show overlay
    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';

    const chevron = document.getElementById('drawer-chevron');
    if (chevron) {
        chevron.classList.remove('animate-bounce');
        chevron.style.transform = 'rotate(180deg)';
    }

    setTimeout(() => {
        overlay.classList.add('is-visible');
        drawer.classList.add('is-open');
    }, 10);
}

function closeCartDrawer() {
    const drawer = document.getElementById('cart-drawer');
    const overlay = document.getElementById('cart-drawer-overlay');
    if (!drawer || !overlay) return;

    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';

    const chevron = document.getElementById('drawer-chevron');
    if (chevron) {
        chevron.style.transform = '';
        chevron.classList.add('animate-bounce');
    }

    setTimeout(() => {
        overlay.classList.add('is-hidden');
    }, 350);
}

// Global hook for inline onclick attributes rendered inside Drawer
window.updateCartItemQty = function (index, delta) {
    if (cart[index]) {
        cart[index].quantity += delta;
        if (cart[index].quantity <= 0) {
            cart.splice(index, 1);
        }
        localStorage.setItem('qr_menu_cart', JSON.stringify(cart));
        updateCartUI();
        openCartDrawer();

        if (cart.length === 0) closeCartDrawer();
    }
};

window.updateCartItemNotes = function (index, value) {
    if (cart[index]) {
        cart[index].notes = value.trim();
        localStorage.setItem('qr_menu_cart', JSON.stringify(cart));
    }
};

window.removeCartItem = function (index) {
    cart.splice(index, 1);
    localStorage.setItem('qr_menu_cart', JSON.stringify(cart));
    updateCartUI();
    openCartDrawer();

    if (cart.length === 0) closeCartDrawer();
};

function setupCartEvent() {
    const confirmBtn = document.getElementById('cart-confirm-btn');
    const drawerBtn = document.getElementById('drawer-whatsapp-btn');
    const closeDrawerBtn = document.getElementById('close-cart-drawer');
    const overlay = document.getElementById('cart-drawer-overlay');

    if (confirmBtn) confirmBtn.addEventListener('click', sendWhatsAppMessage);
    if (drawerBtn) drawerBtn.addEventListener('click', sendWhatsAppMessage);

    const drawerPickupBtn = document.getElementById('drawer-pickup-btn');
    if (drawerPickupBtn) drawerPickupBtn.addEventListener('click', openPickupDrawer);

    if (closeDrawerBtn) {
        closeDrawerBtn.addEventListener('click', closeCartDrawer);
    }

    if (overlay) {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeCartDrawer();
        });
    }
}

/**
 * Fetches and strictly renders the exclusive promo Banners.
 */
async function fetchAndRenderBanners() {
    try {
        const response = await fetch(BANNERS_API_URL);
        if (!response.ok) return;

        const bannersRaw = await response.json();
        const validBanners = bannersRaw.map(item => {
            const normalized = {};
            for (const key in item) {
                normalized[key.toLowerCase().trim()] = item[key];
            }
            return normalized;
        }).filter(b => b.imageurl || b.image);

        if (validBanners.length === 0) return;

        const bannersSection = document.getElementById('banners-section');
        const bannersContainer = document.getElementById('banners-container');

        bannersContainer.innerHTML = '';

        validBanners.forEach(banner => {
            const imgUrl = banner.imageurl || banner.image;
            const html = `
                <div class="banner-card">
                    <img src="${imgUrl}" alt="Special Offer" loading="lazy" onerror="this.onerror=null; this.src='${FALLBACK_IMAGE}';">
                </div>
            `;
            bannersContainer.insertAdjacentHTML('beforeend', html);
        });

        hasBanners = true;

        if (activeCategory === 'الكل' && !searchQuery) {
            bannersSection.classList.remove('hidden');
        }

        // Desktop horizontal scrolling
        bannersContainer.addEventListener('wheel', (e) => {
            if (e.deltaY !== 0) {
                e.preventDefault();
                bannersContainer.scrollBy({
                    left: e.deltaY < 0 ? -300 : 300,
                    behavior: 'smooth'
                });
            }
        });

        // ── Autoplay + Indicators ────────────────────────────────────────────
        const totalBanners = validBanners.length;
        let currentBannerIndex = 0;
        let autoPlayTimer = null;

        function scrollToBanner(index) {
            const cards = bannersContainer.querySelectorAll('.banner-card');
            if (!cards[index]) return;
            // Never use scrollIntoView — when the user has scrolled past the banners,
            // block:'nearest' would pull the entire page back up to show them.
            // Instead, scroll only the carousel container horizontally.
            const card = cards[index];
            const targetLeft = card.offsetLeft - (bannersContainer.offsetWidth - card.offsetWidth) / 2;
            bannersContainer.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
            updateBannerIndicators(index);
            currentBannerIndex = index;
        }

        function updateBannerIndicators(activeIndex) {
            document.querySelectorAll('.banner-dot').forEach((dot, i) => {
                dot.classList.toggle('banner-dot--active', i === activeIndex);
            });
        }

        function startAutoPlay() {
            if (totalBanners <= 1) return;
            autoPlayTimer = setInterval(() => {
                scrollToBanner((currentBannerIndex + 1) % totalBanners);
            }, 3500);
        }

        function stopAutoPlay() {
            clearInterval(autoPlayTimer);
        }

        function resetAutoPlay() {
            stopAutoPlay();
            setTimeout(startAutoPlay, 4000);
        }

        // Build indicator dots
        const indicatorsEl = document.getElementById('banner-indicators');
        if (indicatorsEl && totalBanners > 1) {
            indicatorsEl.innerHTML = validBanners.map((_, i) =>
                `<button class="banner-dot${i === 0 ? ' banner-dot--active' : ''}" data-index="${i}" aria-label="Banner ${i + 1}"></button>`
            ).join('');

            indicatorsEl.addEventListener('click', (e) => {
                const dot = e.target.closest('.banner-dot');
                if (!dot) return;
                scrollToBanner(parseInt(dot.dataset.index, 10));
                resetAutoPlay();
            });
        }

        // Sync indicators with manual swipe
        if (totalBanners > 1) {
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const cards = Array.from(bannersContainer.querySelectorAll('.banner-card'));
                        const idx = cards.indexOf(entry.target);
                        if (idx !== -1) { updateBannerIndicators(idx); currentBannerIndex = idx; }
                    }
                });
            }, { root: bannersContainer, threshold: 0.5 });
            bannersContainer.querySelectorAll('.banner-card').forEach(c => observer.observe(c));
        }

        // Pause on hover / touch
        bannersContainer.addEventListener('mouseenter', stopAutoPlay);
        bannersContainer.addEventListener('mouseleave', startAutoPlay);
        bannersContainer.addEventListener('touchstart', stopAutoPlay, { passive: true });
        bannersContainer.addEventListener('touchend', () => setTimeout(startAutoPlay, 2500), { passive: true });

        startAutoPlay();

        // Desktop nav arrows (index-aware)
        const prevBtn = document.getElementById('prev-banner-btn');
        const nextBtn = document.getElementById('next-banner-btn');

        if (prevBtn && nextBtn) {
            prevBtn.addEventListener('click', () => {
                scrollToBanner((currentBannerIndex - 1 + totalBanners) % totalBanners);
                resetAutoPlay();
            });
            nextBtn.addEventListener('click', () => {
                scrollToBanner((currentBannerIndex + 1) % totalBanners);
                resetAutoPlay();
            });
        }

    } catch (e) {
        // Silently fail — menu core remains functional without banners
    }
}

/**
 * Bottom Navigation & Features
 */
function setupBottomNav() {
    setupCartEvent(); // Setup regular cart events

    const navHome = document.getElementById('nav-home');
    const navOffers = document.getElementById('nav-offers');
    const navCart = document.getElementById('nav-cart');
    const navHistory = document.getElementById('nav-history');

    const navItems = document.querySelectorAll('.nav-item');

    function setActiveTab(tabEl) {
        navItems.forEach(item => item.classList.remove('active'));
        if (tabEl) tabEl.classList.add('active');
    }

    if (navHome) {
        navHome.addEventListener('click', (e) => {
            e.preventDefault();
            setActiveTab(navHome);

            // Reset to "الكل" and clear search and refresh
            activeCategory = 'الكل';
            searchQuery = '';
            if (searchInput) searchInput.value = '';

            // Just standard render
            renderCategories();
            renderMenu();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    if (navOffers) {
        navOffers.addEventListener('click', (e) => {
            e.preventDefault();
            setActiveTab(navOffers);

            // Reset search/category visually, but logically we filter by offers
            activeCategory = '';
            searchQuery = '';
            if (searchInput) searchInput.value = '';
            renderCategories();

            // Custom Offer Render Logic
            const offersData = menuData.filter(item => {
                const salePrice = item.sale_price ? parsePrice(item.sale_price) : 0;
                const origPrice = item.price ? parsePrice(item.price) : 0;
                return salePrice > 0 && salePrice < origPrice;
            });

            // Borrow render logic from renderMenu but explicitly use offersData
            menuContainer.innerHTML = '';

            const bannersSection = document.getElementById('banners-section');
            if (bannersSection && hasBanners) bannersSection.classList.remove('hidden');

            const menuTitleSection = document.getElementById('menu-title-section');
            if (menuTitleSection) menuTitleSection.classList.add('hidden'); // Optional

            if (offersData.length === 0) {
                menuContainer.innerHTML = `
                    <div class="empty-state">
                        <h3 class="empty-state-title">لا توجد عروض حالياً</h3>
                        <p class="empty-state-desc">تابعنا لمعرفة أحدث العروض والخصومات.</p>
                    </div>
                `;
                return;
            }

            // Temporarily replace filteredData so modalling works correctly
            filteredData = offersData;

            offersData.forEach((item, index) => {
                const availabilityStr = String(item.available).trim().toLowerCase();
                const isAvailable = availabilityStr !== 'غير متاح' && availabilityStr !== 'false' && availabilityStr !== 'no';
                const priceHTML = getPriceHTML(item, true);
                const imageUrl = item.imageurl || item.image || item.image_url || FALLBACK_IMAGE;

                let badgeHTML = '<span class="card-badge card-badge--spicy" style="background:#f59e0b">عرض خاص</span>';

                const cardHTML = `
                    <article class="menu-card ${!isAvailable ? 'menu-card--unavailable' : ''}" data-index="${index}">
                        <div class="card-img-wrap">
                            <img src="${imageUrl}" loading="lazy" class="card-img">
                            ${badgeHTML}
                            <button class="card-fav-btn ${isFavorite(item.name) ? 'card-fav-btn--active' : ''}" data-name="${item.name}" aria-label="Add to favorites">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
                            </button>
                        </div>
                        <div class="card-body">
                            <div>
                                <h3 class="card-title">${item.name}</h3>
                                <p class="card-desc">${item.description || ''}</p>
                            </div>
                            <div class="card-footer">
                                <div class="card-price-wrapper">${priceHTML}</div>
                                <button ${!isAvailable ? 'disabled' : ''} class="card-add-btn">
                                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clip-rule="evenodd" /></svg>
                                </button>
                            </div>
                        </div>
                    </article>
                `;
                menuContainer.insertAdjacentHTML('beforeend', cardHTML);
            });

            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    if (navCart) {
        navCart.addEventListener('click', (e) => {
            e.preventDefault();
            // We don't necessarily set active tab for cart, it's just an action
            openCartDrawer();
        });
    }

    if (navHistory) {
        navHistory.addEventListener('click', (e) => {
            e.preventDefault();
            openHistoryDrawer();
        });
    }

    const navFav = document.getElementById('nav-fav');
    if (navFav) {
        navFav.addEventListener('click', (e) => {
            e.preventDefault();
            openFavoritesDrawer();
        });
    }
    const closeFavBtn = document.getElementById('close-fav-drawer');
    const favOverlay = document.getElementById('fav-drawer-overlay');
    if (closeFavBtn) closeFavBtn.addEventListener('click', closeFavoritesDrawer);
    if (favOverlay) favOverlay.addEventListener('click', closeFavoritesDrawer);

    const closeHistoryBtn = document.getElementById('close-history-drawer');
    const historyOverlay = document.getElementById('history-drawer-overlay');
    if (closeHistoryBtn) closeHistoryBtn.addEventListener('click', closeHistoryDrawer);
    if (historyOverlay) historyOverlay.addEventListener('click', closeHistoryDrawer);

    const closePickupBtn = document.getElementById('close-pickup-drawer');
    const pickupOverlay = document.getElementById('pickup-drawer-overlay');
    const pickupConfirmBtn = document.getElementById('pickup-confirm-btn');
    if (closePickupBtn) closePickupBtn.addEventListener('click', closePickupDrawer);
    if (pickupOverlay) pickupOverlay.addEventListener('click', (e) => { if (e.target === pickupOverlay) closePickupDrawer(); });
    if (pickupConfirmBtn) pickupConfirmBtn.addEventListener('click', dispatchPickupOrder);

    const closeBranchBtn = document.getElementById('close-branch-drawer');
    const branchOverlay = document.getElementById('branch-drawer-overlay');
    if (closeBranchBtn) closeBranchBtn.addEventListener('click', closeBranchSelector);
    if (branchOverlay) branchOverlay.addEventListener('click', (e) => {
        if (e.target === branchOverlay) closeBranchSelector();
    });

    // Status nav
    const navStatus = document.getElementById('nav-status');
    if (navStatus) {
        navStatus.addEventListener('click', (e) => {
            e.preventDefault();
            openStatusDrawer();
        });
    }

    const closeStatusBtn = document.getElementById('close-status-drawer');
    const statusOverlay = document.getElementById('status-drawer-overlay');
    if (closeStatusBtn) closeStatusBtn.addEventListener('click', closeStatusDrawer);
    if (statusOverlay) statusOverlay.addEventListener('click', closeStatusDrawer);

    const trackBtn = document.getElementById('status-track-btn');
    if (trackBtn) {
        trackBtn.addEventListener('click', () => {
            const input = document.getElementById('status-order-input');
            if (input && input.value.trim()) checkOrderStatus(input.value.trim());
        });
    }

    const statusInput = document.getElementById('status-order-input');
    if (statusInput) {
        statusInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const val = statusInput.value.trim();
                if (val) checkOrderStatus(val);
            }
        });
    }
}

function openFavoritesDrawer() {
    const drawer = document.getElementById('fav-drawer');
    const overlay = document.getElementById('fav-drawer-overlay');
    const list = document.getElementById('fav-drawer-list');
    if (!drawer || !list) return;

    list.innerHTML = '';
    const favItems = menuData.filter(item => isFavorite(item.name));

    if (favItems.length === 0) {
        list.innerHTML = '<div class="empty-state" style="padding:32px 0"><p class="empty-state-desc">لا توجد عناصر في المفضلة</p></div>';
    } else {
        favItems.forEach(item => {
            const imageUrl = item.imageurl || item.image || item.image_url || FALLBACK_IMAGE;
            const priceHTML = getPriceHTML(item, true);
            const availabilityStr = String(item.available).trim().toLowerCase();
            const isAvailable = availabilityStr !== 'غير متاح' && availabilityStr !== 'false' && availabilityStr !== 'no';
            const safeName = item.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            list.insertAdjacentHTML('beforeend', `
                <div class="fav-item">
                    <img src="${imageUrl}" class="fav-item-img" loading="lazy"
                         onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}'">
                    <div class="fav-item-info">
                        <span class="fav-item-name">${item.name}</span>
                        <div class="fav-item-price">${priceHTML}</div>
                    </div>
                    <div class="fav-item-actions">
                        <button ${!isAvailable ? 'disabled' : ''} onclick="window._favAdd('${safeName}')" class="fav-add-btn" aria-label="Add to cart">
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clip-rule="evenodd"/></svg>
                        </button>
                        <button onclick="window._favRemove('${safeName}')" class="fav-remove-btn" aria-label="Remove from favorites">
                            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                        </button>
                    </div>
                </div>
            `);
        });
    }

    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { overlay.classList.add('is-visible'); drawer.classList.add('is-open'); }, 10);
}

function closeFavoritesDrawer() {
    const drawer = document.getElementById('fav-drawer');
    const overlay = document.getElementById('fav-drawer-overlay');
    if (!drawer || !overlay) return;
    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';
    setTimeout(() => overlay.classList.add('is-hidden'), 350);
}

window._favAdd = function(name) {
    const item = menuData.find(i => i.name === name);
    if (!item) return;
    if (parseVariants(item.variants || '').length > 0) {
        closeFavoritesDrawer();
        openModal(item);
        return;
    }
    addToCart(item, getEffectivePrice(item), 1, null);
};

window._favRemove = function(name) {
    const idx = favorites.indexOf(name);
    if (idx > -1) {
        favorites.splice(idx, 1);
        localStorage.setItem('qr_menu_favorites', JSON.stringify(favorites));
        updateFavBadge();
    }
    document.querySelectorAll(`.card-fav-btn[data-name="${name}"]`).forEach(btn => {
        btn.classList.remove('card-fav-btn--active');
    });
    openFavoritesDrawer();
};

function openHistoryDrawer() {
    const drawer = document.getElementById('history-drawer');
    const overlay = document.getElementById('history-drawer-overlay');
    const list = document.getElementById('history-drawer-list');

    if (!drawer || !list) return;

    const orderHistory = JSON.parse(localStorage.getItem('qr_order_history')) || [];

    list.innerHTML = '';

    if (orderHistory.length === 0) {
        list.innerHTML = '<div class="empty-state" style="padding:32px 0"><p class="empty-state-desc">لا توجد طلبات سابقة</p></div>';
    } else {
        orderHistory.forEach((order, index) => {
            const dateObj = new Date(order.date);
            const dateStr = dateObj.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

            const itemsSummary = order.items.map(i => `${i.quantity}x ${i.name}`).join('، ');
            const isPickup = order.type === 'pickup';
            const typeBadge = isPickup
                ? `<span class="history-type-badge history-type-badge--pickup">استلام</span>`
                : '';

            const html = `
            <div class="history-item">
                <div class="history-item-header">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <span class="history-date">${dateStr}</span>
                        ${typeBadge}
                    </div>
                    <span class="history-total">${order.total} ${order.currency}</span>
                </div>
                ${isPickup && order.customerName ? `<div class="history-customer-name">${order.customerName}</div>` : ''}
                <div class="history-items-list">${itemsSummary}</div>
                <button onclick="reorderPrevious(${index})" class="btn-reorder">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                    إعادة الطلب
                </button>
            </div>
            `;
            list.insertAdjacentHTML('beforeend', html);
        });
    }

    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';

    setTimeout(() => {
        overlay.classList.add('is-visible');
        drawer.classList.add('is-open');
    }, 10);
}

function closeHistoryDrawer() {
    const drawer = document.getElementById('history-drawer');
    const overlay = document.getElementById('history-drawer-overlay');
    if (!drawer || !overlay) return;

    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';

    setTimeout(() => {
        overlay.classList.add('is-hidden');
    }, 350);
}

// ── STATUS DRAWER ────────────────────────────────────────────────────────────

async function checkOrderStatus(orderId) {
    const resultEl = document.getElementById('status-result');
    if (!resultEl) return;

    resultEl.classList.remove('hidden');
    resultEl.innerHTML = `<div class="status-loading"><div class="status-spinner"></div><span>جاري البحث عن طلبك...</span></div>`;

    try {
        const res = await fetch(STATUS_API_URL, { cache: 'no-store' });

        let rows = [];
        if (res.ok) {
            try { rows = await res.json(); } catch (_) { rows = []; }
        }
        if (!Array.isArray(rows)) rows = [];

        if (rows.length === 0) {
            resultEl.innerHTML = `
                <div class="status-not-found">
                    <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                    </svg>
                    <p>لم يتم العثور على طلبك</p>
                    <span>لم يتم تحديث حالة طلبك بعد، حاول لاحقاً</span>
                </div>`;
            return;
        }

        const order = rows.find(row => {
            const id = (row.OrderID || row.orderid || row['رقم الطلب'] || '').trim();
            return id.toLowerCase() === orderId.toLowerCase();
        });

        if (!order) {
            resultEl.innerHTML = `
                <div class="status-not-found">
                    <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                    </svg>
                    <p>لم يتم العثور على طلبك</p>
                    <span>تأكد من رقم الطلب أو تواصل معنا</span>
                </div>`;
            return;
        }

        const statusText = (order.Status || order.status || order['الحالة'] || '').trim();
        const notes = (order.Notes || order.notes || order['ملاحظات'] || '').trim();
        const config = STATUS_CONFIG[statusText] || { step: 0, color: '#f59e0b', desc: statusText };
        const isCancelled = statusText === 'ملغي';

        let stepsHTML = '';
        if (!isCancelled) {
            stepsHTML = `<div class="status-steps">` +
                STATUS_STEPS_LABELS.map((label, i) => {
                    const isDone = i < config.step;
                    const isCurrent = i === config.step;
                    return `<div class="status-step${isDone ? ' done' : ''}${isCurrent ? ' current' : ''}">
                        <div class="status-step-dot"></div>
                        <span class="status-step-label">${label}</span>
                    </div>`;
                }).join('') + `</div>`;
        }

        resultEl.innerHTML = `
            <div class="status-card">
                <div class="status-card-header">
                    <span class="status-order-id-label">${orderId}</span>
                    <span class="status-badge" style="background:${config.color}22;color:${config.color};">${statusText}</span>
                </div>
                <p class="status-desc-text">${config.desc}</p>
                ${notes ? `<p class="status-notes-text">${notes}</p>` : ''}
                ${stepsHTML}
            </div>`;
    } catch (_) {
        resultEl.innerHTML = `
            <div class="status-not-found">
                <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                </svg>
                <p>لم يتم العثور على طلبك</p>
                <span>تأكد من رقم الطلب أو تواصل معنا</span>
            </div>`;
    }
}

function openStatusDrawer() {
    const drawer = document.getElementById('status-drawer');
    const overlay = document.getElementById('status-drawer-overlay');
    const recentList = document.getElementById('status-recent-list');
    const resultEl = document.getElementById('status-result');
    const inputEl = document.getElementById('status-order-input');

    if (!drawer) return;

    if (resultEl) resultEl.classList.add('hidden');
    if (inputEl) inputEl.value = '';

    const orderHistory = JSON.parse(localStorage.getItem('qr_order_history')) || [];
    const withIds = orderHistory.filter(o => o.orderId);

    if (recentList) {
        if (withIds.length === 0) {
            recentList.innerHTML = '<p class="status-empty-text">أرسل طلبك أولاً لتتمكن من تتبعه</p>';
        } else {
            recentList.innerHTML = withIds.slice(0, 3).map(order => {
                const dateStr = new Date(order.date).toLocaleDateString('ar-EG', {
                    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                });
                return `
                    <div class="status-recent-item">
                        <div class="status-recent-info">
                            <span class="status-recent-id">${order.orderId}</span>
                            <span class="status-recent-date">${dateStr}</span>
                        </div>
                        <button onclick="window._trackOrder('${order.orderId}')" class="btn-track-order">تتبع</button>
                    </div>`;
            }).join('');
        }
    }

    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
        overlay.classList.add('is-visible');
        drawer.classList.add('is-open');
    }, 10);
}

function closeStatusDrawer() {
    const drawer = document.getElementById('status-drawer');
    const overlay = document.getElementById('status-drawer-overlay');
    if (!drawer || !overlay) return;

    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';

    setTimeout(() => overlay.classList.add('is-hidden'), 350);
}

window._trackOrder = function (orderId) {
    const input = document.getElementById('status-order-input');
    if (input) input.value = orderId;
    checkOrderStatus(orderId);
};

// ── END STATUS DRAWER ────────────────────────────────────────────────────────

// ── PICKUP ORDER DRAWER ──────────────────────────────────────────────────────

function openPickupDrawer() {
    if (cart.length === 0) return;

    const drawer = document.getElementById('pickup-drawer');
    const overlay = document.getElementById('pickup-drawer-overlay');
    const totalEl = document.getElementById('pickup-total-price');
    const nameInput = document.getElementById('pickup-name-input');
    const phoneInput = document.getElementById('pickup-phone-input');
    const notesInput = document.getElementById('pickup-notes-input');

    if (!drawer) return;

    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';
    if (notesInput) notesInput.value = '';

    let total = 0;
    let ccyDisplay = 'ج.م';
    cart.forEach(c => {
        total += c.parsedPrice * c.quantity;
        if (c.currency) ccyDisplay = c.currency;
    });
    if (totalEl) totalEl.textContent = `${total} ${ccyDisplay}`;

    closeCartDrawer();

    overlay.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
        overlay.classList.add('is-visible');
        drawer.classList.add('is-open');
    }, 10);
}

function closePickupDrawer() {
    const drawer = document.getElementById('pickup-drawer');
    const overlay = document.getElementById('pickup-drawer-overlay');
    if (!drawer || !overlay) return;

    drawer.classList.remove('is-open');
    overlay.classList.remove('is-visible');
    document.body.style.overflow = '';

    setTimeout(() => overlay.classList.add('is-hidden'), 350);
}

function dispatchPickupOrder() {
    if (cart.length === 0) return;

    const nameInput = document.getElementById('pickup-name-input');
    const phoneInput = document.getElementById('pickup-phone-input');
    const notesInput = document.getElementById('pickup-notes-input');

    const name = nameInput ? nameInput.value.trim() : '';
    if (!name) {
        if (nameInput) {
            nameInput.focus();
            nameInput.classList.add('pickup-field-error');
            setTimeout(() => nameInput.classList.remove('pickup-field-error'), 2000);
        }
        return;
    }

    const phone = phoneInput ? phoneInput.value.trim() : '';
    const notes = notesInput ? notesInput.value.trim() : '';
    const orderId = generateOrderId();
    let total = 0;
    let ccy = '';

    let msg = `🏪 *طلب استلام من المطعم*\n`;
    msg += `━━━━━━━━━━━━━━━━━━\n`;
    msg += `*رقم الطلب:* ${orderId}\n`;
    msg += `*اسم العميل:* ${name}\n`;
    if (phone) msg += `*التليفون:* ${phone}\n`;
    msg += `\n`;

    cart.forEach(c => {
        const displayPriceStr = String(c.displayPrice);
        const priceDisplay = displayPriceStr.includes('ج.م') ? displayPriceStr : `${displayPriceStr} ج.م`;
        const origPriceStr = String(c.originalPrice);
        const origDisplay = origPriceStr.includes('ج.م') ? origPriceStr : `${origPriceStr} ج.م`;
        const priceInfo = c.salePrice ? `${priceDisplay} (وفر من ${origDisplay})` : priceDisplay;

        msg += ` *${c.quantity}* ${c.name}\n`;
        msg += `   السعر: ${priceInfo}\n`;
        if (c.notes) msg += `   ملاحظة: ${c.notes}\n`;

        total += (c.parsedPrice * c.quantity);
        if (!ccy && c.currency) ccy = c.currency;
    });

    const ccyDisplay = ccy || 'ج.م';
    msg += `\n━━━━━━━━━━━━━━━━━━\n`;
    if (notes) msg += `*ملاحظات:* ${notes}\n`;
    msg += `*طريقة الدفع:* الدفع عند استلام الطلب\n`;
    msg += `*الإجمالي المطلوب: ${total} ${ccyDisplay}*\n`;

    registerOrderInSheet(orderId, name, phone, cart, total, 'pickup', notes);

    const encodedMsg = encodeURIComponent(msg);
    const sanitizedPhone = normalizePhone(whatsappPhone);

    trackEvent('pickup_order', { value: total, items_count: cart.length });
    window.open(`https://wa.me/${sanitizedPhone}?text=${encodedMsg}`, '_blank');

    const orderHistory = JSON.parse(localStorage.getItem('qr_order_history')) || [];
    orderHistory.unshift({
        date: new Date().toISOString(),
        orderId: orderId,
        items: [...cart],
        total: total,
        currency: ccyDisplay,
        type: 'pickup',
        customerName: name
    });
    if (orderHistory.length > 10) orderHistory.pop();
    localStorage.setItem('qr_order_history', JSON.stringify(orderHistory));

    cart = [];
    localStorage.removeItem('qr_menu_cart');
    updateCartUI();
    closePickupDrawer();
}

// ── END PICKUP ORDER DRAWER ───────────────────────────────────────────────────

window.reorderPrevious = function (index) {
    const orderHistory = JSON.parse(localStorage.getItem('qr_order_history')) || [];
    if (orderHistory[index]) {
        const oldItems = orderHistory[index].items;

        // Merge into current cart
        oldItems.forEach(oldItem => {
            const existingIndex = cart.findIndex(c => c.name === oldItem.name);
            if (existingIndex > -1) {
                cart[existingIndex].quantity += oldItem.quantity;
            } else {
                cart.push(oldItem);
            }
        });

        localStorage.setItem('qr_menu_cart', JSON.stringify(cart));
        updateCartUI(true);
        closeHistoryDrawer();
        openCartDrawer(); // Show them the loaded cart

        // Haptic feedback
        if (navigator.vibrate) navigator.vibrate([50, 50, 50]);
    }
};
