import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './lib/supabase.js';
import { useInstallPrompt } from './hooks/useInstallPrompt.js';
import AuthScreen from './components/AuthScreen.jsx';
import ProductsTab from './components/ProductsTab.jsx';
import OrdersTab from './components/OrdersTab.jsx';

const CATEGORIES = [
  { value: 'spare_parts', label: 'قطع غيار' },
  { value: 'screens', label: 'شاشات' },
  { value: 'batteries', label: 'بطاريات' },
  { value: 'accessories', label: 'إكسسوارات' },
];

const STOCK_OPTIONS = [
  { value: 'in_stock', label: 'متوفر' },
  { value: 'low_stock', label: 'كمية محدودة' },
  { value: 'out_of_stock', label: 'غير متوفر' },
];

const STATUS_LABELS = {
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
};

const ADMIN_DISPLAY_NAME = 'وفرهالي';
const THEME_STORAGE_KEY = 'wafrhaly_theme';
const CART_STORAGE_KEY = 'wafrhaly_cart';
const LOGO_SRC = '/logo.png';
const STORAGE_BUCKET = 'product-images';

function isValidPersonName(name) {
  const clean = (name || '').trim();
  if (clean.length < 2) return false;
  const lower = clean.toLowerCase();
  return !['وفرهالي', 'admin', 'administrator', 'user', 'support'].includes(lower);
}

function getPeerLabel(peer) {
  if (!peer) return '';
  if (peer.role === 'admin') return ADMIN_DISPLAY_NAME;
  return (
    peer.full_name?.trim() ||
    peer.shop_name?.trim() ||
    peer.email?.trim() ||
    `مستخدم #${String(peer.id).slice(0, 6)}`
  );
}

function formatMessageTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function extractStoragePath(publicUrl) {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const marker = `/object/public/${STORAGE_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0]);
}

async function removeStorageFileByUrl(publicUrl) {
  const path = extractStoragePath(publicUrl);
  if (!path) return;
  await supabase.storage.from(STORAGE_BUCKET).remove([path]);
}

function BrandLogo({ compact = false }) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`brand-logo ${compact ? 'is-compact' : ''}`}>
      {!imgFailed ? (
        <img
          src={LOGO_SRC}
          alt={ADMIN_DISPLAY_NAME}
          className="brand-logo-img"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="brand-mark" aria-hidden="true">و</span>
      )}
      <span className="brand-text">
        <strong>{ADMIN_DISPLAY_NAME}</strong>
        {!compact && <small>سوق قطع الغيار والشاشات</small>}
      </span>
    </div>
  );
}

function ChatBrandIdleCard({ hasPeers, onOpenLatest }) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="wa-brand-idle">
      <div className="wa-brand-card">
        {!imgFailed ? (
          <img
            src={LOGO_SRC}
            alt={ADMIN_DISPLAY_NAME}
            className="wa-brand-logo-img"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="wa-brand-badge">و</span>
        )}
        <h3>{ADMIN_DISPLAY_NAME}</h3>
        <p>اختر محادثة من القائمة لعرض الرسائل والبدء في المراسلة.</p>
        {hasPeers && (
          <button type="button" className="btn-accent" onClick={onOpenLatest}>
            دخول المحادثة
          </button>
        )}
      </div>
    </div>
  );
}

async function uploadProductImage(file) {
  if (!file) return null;
  const ext = file.name.split('.').pop();
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(fileName, file, { cacheControl: '3600', upsert: false });

  if (error) throw error;

  const { data } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(fileName);

  return data.publicUrl;
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  const { canInstall, installApp } = useInstallPrompt();

  const [session, setSession] = useState(null);
  const [role, setRole] = useState('user');
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [tab, setTab] = useState('products');

  // Toast & Confirm Modal
  const [toast, setToast] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const toastTimerRef = useRef(null);

  // Search, Filters & Sort
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Cart & Orders
  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [orders, setOrders] = useState([]);
  const [checkingOut, setCheckingOut] = useState(false);

  // Product detail & admin edit/delete
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '',
    category: 'spare_parts',
    brand: '',
    model_compat: '',
    price: '',
    stock_status: 'in_stock',
  });
  const [editImage, setEditImage] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState(false);

  // Data
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [requests, setRequests] = useState([]);
  const [rejectNotes, setRejectNotes] = useState({});
  const [errorMsg, setErrorMsg] = useState('');

  // Admin Users Management
  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');

  // Profile state + in-app password update
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    phone: '',
    shop_name: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Chat state
  const [peers, setPeers] = useState([]);
  const [activePeerId, setActivePeerId] = useState('');
  const [messages, setMessages] = useState([]);
  const [unreadBySender, setUnreadBySender] = useState({});
  const [lastMsgByPeer, setLastMsgByPeer] = useState({});
  const [senderProfiles, setSenderProfiles] = useState({});
  const [chatSearch, setChatSearch] = useState('');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatImage, setChatImage] = useState(null);
  const [chatPreview, setChatPreview] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingPeers, setLoadingPeers] = useState(false);
  const messagesEndRef = useRef(null);

  // Admin direct add form
  const [directForm, setDirectForm] = useState({
    title: '',
    category: 'spare_parts',
    brand: '',
    model_compat: '',
    price: '',
    stock_status: 'in_stock',
  });
  const [directImage, setDirectImage] = useState(null);
  const [directPreview, setDirectPreview] = useState('');
  const [submittingDirect, setSubmittingDirect] = useState(false);

  // User request modal
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [editingRequestId, setEditingRequestId] = useState(null);
  const [reqForm, setReqForm] = useState({
    title: '',
    category: 'spare_parts',
    brand: '',
    model_compat: '',
    price: '',
    notes: '',
    image_url: null,
  });
  const [reqImage, setReqImage] = useState(null);
  const [submittingReq, setSubmittingReq] = useState(false);

  const isAdmin = role === 'admin';
  const hasValidUserName = isAdmin || isValidPersonName(profileForm.full_name);

  function showToast(message, type = 'success') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }

  const productsById = useMemo(() => {
    const map = new Map();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const profilesById = useMemo(() => {
    const map = new Map();
    for (const u of usersList) map.set(u.id, u);
    for (const p of peers) if (!map.has(p.id)) map.set(p.id, p);
    for (const [id, prof] of Object.entries(senderProfiles)) if (!map.has(id)) map.set(id, prof);
    return map;
  }, [usersList, peers, senderProfiles]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + (item.qty || 1), 0),
    [cart]
  );

  const totalUnread = useMemo(
    () => Object.values(unreadBySender).reduce((acc, n) => acc + (n || 0), 0),
    [unreadBySender]
  );

  const peersMap = useMemo(() => {
    const map = new Map();
    for (const p of peers) map.set(p.id, p);
    return map;
  }, [peers]);

  const sortedFilteredPeers = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return [...peers]
      .filter((p) => {
        if (!q) return true;
        return getPeerLabel(p).toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const ta = lastMsgByPeer[a.id]?.created_at
          ? new Date(lastMsgByPeer[a.id].created_at).getTime()
          : 0;
        const tb = lastMsgByPeer[b.id]?.created_at
          ? new Date(lastMsgByPeer[b.id].created_at).getTime()
          : 0;
        return tb - ta;
      });
  }, [peers, chatSearch, lastMsgByPeer]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleFilter === 'user' && u.role !== 'user') return false;
      if (userRoleFilter === 'admin' && u.role !== 'admin') return false;
      if (userRoleFilter === 'incomplete' && isValidPersonName(u.full_name)) return false;
      if (!q) return true;
      const hay = [u.full_name, u.email, u.phone, u.shop_name, u.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [usersList, userSearch, userRoleFilter]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (!directImage) {
      setDirectPreview('');
      return;
    }
    const url = URL.createObjectURL(directImage);
    setDirectPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [directImage]);

  useEffect(() => {
    if (!chatImage) {
      setChatPreview('');
      return;
    }
    const url = URL.createObjectURL(chatImage);
    setChatPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chatImage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, tab, activePeerId]);

  useEffect(() => {
    let active = true;

    async function syncSession(currentSession) {
      if (!active) return;
      setSession(currentSession);

      const user = currentSession?.user;
      if (!user) {
        setRole('user');
        setLoadingAuth(false);
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('role, full_name, phone, shop_name')
        .eq('id', user.id)
        .maybeSingle();

      if (!active) return;
      if (error) {
        console.error('ROLE ERROR:', error);
        setRole('user');
      } else {
        const currentRole = data?.role || 'user';
        const metaName = user.user_metadata?.full_name?.trim() || '';
        const metaPhone = user.user_metadata?.phone?.trim() || '';
        const metaShop = user.user_metadata?.shop_name?.trim() || '';
        const resolvedName =
          currentRole === 'admin'
            ? ADMIN_DISPLAY_NAME
            : data?.full_name?.trim() || metaName || '';
        const resolvedPhone = data?.phone || metaPhone || '';
        const resolvedShop = data?.shop_name || metaShop || '';

        setRole(currentRole);
        setProfileForm({
          full_name: resolvedName,
          phone: resolvedPhone,
          shop_name: resolvedShop,
        });

        if (currentRole !== 'admin') {
          const patch = {};
          if (!data?.full_name?.trim() && isValidPersonName(metaName)) patch.full_name = metaName;
          if (!data?.phone && metaPhone) patch.phone = metaPhone;
          if (!data?.shop_name && metaShop) patch.shop_name = metaShop;
          if (Object.keys(patch).length > 0) {
            await supabase.from('profiles').update(patch).eq('id', user.id);
          }
        }
      }
      setLoadingAuth(false);
    }

    supabase.auth.getSession().then(({ data }) => syncSession(data.session));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      syncSession(nextSession);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    loadProducts();
    loadRequests();
    loadOrders();
    loadChatPeers();
    loadLastMessages();
    loadUnreadCounts();
    if (role === 'admin') loadUsers();
  }, [session, role]);

  useEffect(() => {
    if (!session || !isAdmin || tab !== 'users') return;
    loadUsers();
  }, [session, isAdmin, tab]);

  useEffect(() => {
    if (!session) return;

    const inboxChannel = supabase
      .channel(`inbox-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `recipient_id=eq.${session.user.id}`,
        },
        (payload) => {
          const msg = payload.new;
          setLastMsgByPeer((prev) => ({ ...prev, [msg.sender_id]: msg }));

          const isViewingThread = tab === 'chat' && activePeerId === msg.sender_id && hasValidUserName;

          if (isViewingThread) {
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
            ensureSenderProfile(msg.sender_id);
            markConversationRead(msg.sender_id);
          } else {
            setUnreadBySender((prev) => ({
              ...prev,
              [msg.sender_id]: (prev[msg.sender_id] || 0) + 1,
            }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(inboxChannel);
    };
  }, [session, tab, activePeerId, hasValidUserName]);

  useEffect(() => {
    if (!session || tab !== 'chat') return;
    loadChatPeers();
    loadLastMessages();
  }, [session, tab, isAdmin]);

  useEffect(() => {
    if (!session || tab !== 'chat' || !activePeerId || !hasValidUserName) return;
    loadMessages(activePeerId);
    markConversationRead(activePeerId);
  }, [session, tab, activePeerId, hasValidUserName]);

  function resetFilters() {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedBrand('all');
    setMaxPrice('');
    setSortBy('newest');
  }

  function handleAddToCart(product) {
    if (product.stock_status === 'out_of_stock') return;
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) => (i.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          id: product.id,
          title: product.title,
          price: Number(product.price),
          qty: 1,
        },
      ];
    });
    showToast(`تمت إضافة "${product.title}" إلى السلة.`);
  }

  function handleUpdateCartQty(productId, nextQty) {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => i.id !== productId));
      return;
    }
    setCart((prev) => prev.map((i) => (i.id === productId ? { ...i, qty: nextQty } : i)));
  }

  async function loadOrders() {
    if (!session) return;
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('ORDERS ERROR:', error);
      return;
    }
    setOrders(data || []);
  }

  async function handleCheckout() {
    if (!session || cart.length === 0 || checkingOut) return;
    setCheckingOut(true);
    setErrorMsg('');
    try {
      const totalPrice = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);

      const { data: order, error: orderError } = await supabase
        .from('orders')
        .insert({
          buyer_id: session.user.id,
          status: 'new',
          total_price: totalPrice,
        })
        .select('*')
        .single();

      if (orderError) throw orderError;

      const itemsPayload = cart.map((item) => ({
        order_id: order.id,
        product_id: item.id,
        title_snapshot: item.title,
        unit_price: Number(item.price),
        quantity: item.qty,
      }));

      const { error: itemsError } = await supabase.from('order_items').insert(itemsPayload);
      if (itemsError) throw itemsError;

      setCart([]);
      await loadOrders();
      setTab('orders');
      showToast('تم إرسال طلبك بنجاح.');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setCheckingOut(false);
    }
  }

  async function handleUpdateOrderStatus(orderId, nextStatus) {
    setErrorMsg('');
    const { error } = await supabase
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', orderId);
    if (error) {
      setErrorMsg(error.message);
      showToast(error.message, 'error');
      return;
    }
    await loadOrders();
    showToast('تم تحديث حالة الطلب.');
  }

  async function ensureSenderProfile(userId) {
    if (!userId || senderProfiles[userId]) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, shop_name, role')
      .eq('id', userId)
      .maybeSingle();

    if (data) {
      setSenderProfiles((prev) => ({ ...prev, [userId]: data }));
    }
  }

  async function loadUsers() {
    if (!session || !isAdmin) return;
    setLoadingUsers(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, phone, shop_name, role, created_at')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setUsersList(data || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingUsers(false);
    }
  }

  async function loadLastMessages() {
    if (!session) return;
    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_id, recipient_id, body, image_url, product_id, created_at')
      .or(`sender_id.eq.${session.user.id},recipient_id.eq.${session.user.id}`)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) return;
    const map = {};
    for (const m of data || []) {
      const peerId = m.sender_id === session.user.id ? m.recipient_id : m.sender_id;
      if (!map[peerId]) map[peerId] = m;
    }
    setLastMsgByPeer(map);
  }

  async function loadUnreadCounts() {
    if (!session) return;
    const { data, error } = await supabase
      .from('messages')
      .select('sender_id')
      .eq('recipient_id', session.user.id)
      .is('read_at', null);

    if (error) return;
    const counts = {};
    for (const row of data || []) {
      counts[row.sender_id] = (counts[row.sender_id] || 0) + 1;
    }
    setUnreadBySender(counts);
  }

  async function markConversationRead(peerId) {
    if (!session || !peerId) return;
    setUnreadBySender((prev) => ({ ...prev, [peerId]: 0 }));
    await supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', session.user.id)
      .eq('sender_id', peerId)
      .is('read_at', null);
  }

  async function loadProducts() {
    setLoadingProducts(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setProducts(data || []);
    } finally {
      setLoadingProducts(false);
    }
  }

  async function loadRequests() {
    const { data, error } = await supabase
      .from('product_requests')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setRequests(data || []);
  }

  async function loadChatPeers() {
    if (!session) return;
    setLoadingPeers(true);
    try {
      if (!isAdmin) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, shop_name, role')
          .eq('role', 'admin')
          .limit(1);

        if (error) throw error;

        const adminList = (data || []).map((p) => ({
          ...p,
          full_name: ADMIN_DISPLAY_NAME,
        }));
        setPeers(adminList);
        if (activePeerId && !adminList.some((p) => p.id === activePeerId)) {
          setActivePeerId('');
        }
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, shop_name, role')
        .neq('id', session.user.id)
        .order('full_name', { ascending: true, nullsFirst: false });

      if (error) throw error;

      const list = data || [];
      setPeers(list);
      if (activePeerId && !list.some((p) => p.id === activePeerId)) {
        setActivePeerId('');
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingPeers(false);
    }
  }

  async function loadMessages(peerId) {
    if (!session || !peerId) return;
    setLoadingMessages(true);
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(
          `and(sender_id.eq.${session.user.id},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${session.user.id})`
        )
        .order('created_at', { ascending: true });

      if (error) throw error;
      const list = data || [];
      setMessages(list);

      const ids = [...new Set(list.map((m) => m.sender_id).filter(Boolean))];
      if (ids.length > 0) {
        const { data: profs, error: profError } = await supabase
          .from('profiles')
          .select('id, full_name, shop_name, role')
          .in('id', ids);

        if (!profError && profs?.length) {
          setSenderProfiles((prev) => {
            const next = { ...prev };
            for (const p of profs) next[p.id] = p;
            return next;
          });
        }
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingMessages(false);
    }
  }

  function handleAskAboutProduct(product) {
    const adminPeer = peers.find((p) => p.role === 'admin') || peers[0];
    setSelectedProduct(null);
    setIsEditingProduct(false);
    setLinkedProductId(product.id);
    setChatText(`استفسار بخصوص: ${product.title}`);
    setTab('chat');
    if (adminPeer) {
      setActivePeerId(adminPeer.id);
      setMobileChatOpen(true);
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (!session) return;
    setProfileMsg('');
    setProfileError('');
    setErrorMsg('');

    const cleanName = profileForm.full_name.trim();
    if (!isAdmin && !isValidPersonName(cleanName)) {
      setProfileError('من فضلك اكتب اسم شخص حقيقي (ثنائي أو كامل) ولا تستخدم اسم الإدارة.');
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {
        full_name: isAdmin ? ADMIN_DISPLAY_NAME : cleanName,
        phone: profileForm.phone.trim() || null,
        shop_name: isAdmin ? ADMIN_DISPLAY_NAME : profileForm.shop_name.trim() || null,
      };

      const { data, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', session.user.id)
        .select('id, full_name, phone, shop_name, role')
        .single();

      if (error) throw error;

      setProfileForm({
        full_name: data?.full_name || payload.full_name,
        phone: data?.phone || '',
        shop_name: data?.shop_name || '',
      });
      setSenderProfiles((prev) => ({
        ...prev,
        [session.user.id]: data || { id: session.user.id, ...payload, role },
      }));
      setProfileMsg('تم حفظ بيانات البروفايل.');
      showToast('تم حفظ بيانات البروفايل.');
      await loadChatPeers();
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUpdatePassword(e) {
    e.preventDefault();
    setPasswordMsg('');
    setPasswordError('');
    if (newPassword.length < 6) {
      setPasswordError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    setUpdatingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setUpdatingPassword(false);
    if (error) {
      setPasswordError(error.message);
    } else {
      setNewPassword('');
      setPasswordMsg('تم تحديث كلمة المرور بنجاح.');
      showToast('تم تحديث كلمة المرور.');
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    const text = chatText.trim();
    if (!session || !activePeerId || (!text && !chatImage) || !hasValidUserName) return;
    setSendingMsg(true);
    setErrorMsg('');
    try {
      const imageUrl = chatImage ? await uploadProductImage(chatImage) : null;
      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: session.user.id,
          recipient_id: activePeerId,
          body: text || (imageUrl ? 'مرفق صورة' : ''),
          image_url: imageUrl,
          product_id: linkedProductId || null,
        })
        .select('*')
        .single();
      if (error) throw error;
      setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
      setLastMsgByPeer((prev) => ({ ...prev, [activePeerId]: data }));
      setChatText('');
      setChatImage(null);
      setLinkedProductId('');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setSendingMsg(false);
    }
  }

  function openProductModal(product) {
    setSelectedProduct(product);
    setIsEditingProduct(false);
    setEditImage(null);
    setEditForm({
      title: product.title || '',
      category: product.category || 'spare_parts',
      brand: product.brand || '',
      model_compat: product.model_compat || '',
      price: String(product.price ?? ''),
      stock_status: product.stock_status || 'in_stock',
    });
  }

  async function handleSaveProductEdit(e) {
    e.preventDefault();
    if (!selectedProduct) return;
    const priceNum = Number(editForm.price);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      showToast('من فضلك أدخل سعراً صحيحاً.', 'error');
      return;
    }

    setErrorMsg('');
    setSavingEdit(true);

    try {
      const oldImageUrl = selectedProduct.image_url;
      let image_url = oldImageUrl;
      if (editImage) {
        image_url = await uploadProductImage(editImage);
      }

      const payload = {
        title: editForm.title.trim(),
        category: editForm.category,
        brand: editForm.brand.trim() || null,
        model_compat: editForm.model_compat.trim() || null,
        price: priceNum,
        stock_status: editForm.stock_status || 'in_stock',
        image_url,
      };

      const { error } = await supabase.from('products').update(payload).eq('id', selectedProduct.id);
      if (error) throw error;

      if (editImage && oldImageUrl && oldImageUrl !== image_url) {
        await removeStorageFileByUrl(oldImageUrl);
      }

      await loadProducts();
      setSelectedProduct((prev) => (prev ? { ...prev, ...payload } : null));
      setIsEditingProduct(false);
      setEditImage(null);
      showToast('تم حفظ تعديلات المنتج.');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  function requestDeleteProduct(product) {
    setConfirmDialog({
      title: 'تأكيد حذف المنتج',
      message: `هل أنت متأكد من حذف "${product.title}" نهائياً؟`,
      confirmLabel: 'حذف نهائي',
      onConfirm: async () => {
        setConfirmDialog(null);
        setErrorMsg('');
        setDeletingProduct(true);
        try {
          const { error } = await supabase.from('products').delete().eq('id', product.id);
          if (error) throw error;
          if (product.image_url) {
            await removeStorageFileByUrl(product.image_url);
          }
          setSelectedProduct(null);
          setIsEditingProduct(false);
          await loadProducts();
          showToast('تم حذف المنتج.');
        } catch (err) {
          setErrorMsg(err.message);
          showToast(err.message, 'error');
        } finally {
          setDeletingProduct(false);
        }
      },
    });
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setTab('products');
    setProducts([]);
    setRequests([]);
    setOrders([]);
    setUsersList([]);
    setMessages([]);
    setUnreadBySender({});
    setLastMsgByPeer({});
    setSenderProfiles({});
    setPeers([]);
    setActivePeerId('');
    setMobileChatOpen(false);
    setErrorMsg('');
  }

  async function handleDirectAdd(e) {
    e.preventDefault();
    const priceNum = Number(directForm.price);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      showToast('من فضلك أدخل سعراً صحيحاً.', 'error');
      return;
    }

    setErrorMsg('');
    setSubmittingDirect(true);
    try {
      const image_url = await uploadProductImage(directImage);
      const { error } = await supabase.from('products').insert({
        title: directForm.title.trim(),
        category: directForm.category,
        brand: directForm.brand.trim() || null,
        model_compat: directForm.model_compat.trim() || null,
        price: priceNum,
        stock_status: directForm.stock_status || 'in_stock',
        image_url,
        created_by: session.user.id,
      });
      if (error) throw error;

      setDirectForm({
        title: '',
        category: 'spare_parts',
        brand: '',
        model_compat: '',
        price: '',
        stock_status: 'in_stock',
      });
      setDirectImage(null);
      await loadProducts();
      showToast('تمت إضافة المنتج مباشرة.');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setSubmittingDirect(false);
    }
  }

  function openNewRequestModal() {
    setEditingRequestId(null);
    setReqForm({
      title: '',
      category: 'spare_parts',
      brand: '',
      model_compat: '',
      price: '',
      notes: '',
      image_url: null,
    });
    setReqImage(null);
    setShowRequestModal(true);
  }

  function openEditRequestModal(req) {
    setEditingRequestId(req.id);
    setReqForm({
      title: req.title || '',
      category: req.category || 'spare_parts',
      brand: req.brand || '',
      model_compat: req.model_compat || '',
      price: String(req.price ?? ''),
      notes: req.notes || '',
      image_url: req.image_url || null,
    });
    setReqImage(null);
    setShowRequestModal(true);
  }

  async function handleSubmitRequest(e) {
    e.preventDefault();
    const priceNum = Number(reqForm.price);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      showToast('من فضلك أدخل سعراً مقترحاً صحيحاً.', 'error');
      return;
    }

    setErrorMsg('');
    setSubmittingReq(true);
    try {
      const oldUrl = reqForm.image_url;
      let image_url = oldUrl;
      if (reqImage) {
        image_url = await uploadProductImage(reqImage);
      }

      if (editingRequestId) {
        const { error } = await supabase
          .from('product_requests')
          .update({
            title: reqForm.title.trim(),
            category: reqForm.category,
            brand: reqForm.brand.trim() || null,
            model_compat: reqForm.model_compat.trim() || null,
            price: priceNum,
            notes: reqForm.notes.trim() || null,
            image_url,
          })
          .eq('id', editingRequestId)
          .eq('status', 'pending');
        if (error) throw error;
        if (reqImage && oldUrl && oldUrl !== image_url) {
          await removeStorageFileByUrl(oldUrl);
        }
        showToast('تم تحديث طلب العرض.');
      } else {
        const { error } = await supabase.from('product_requests').insert({
          requester_id: session.user.id,
          title: reqForm.title.trim(),
          category: reqForm.category,
          brand: reqForm.brand.trim() || null,
          model_compat: reqForm.model_compat.trim() || null,
          price: priceNum,
          notes: reqForm.notes.trim() || null,
          image_url,
          status: 'pending',
        });
        if (error) throw error;
        showToast('تم إرسال طلب العرض للمراجعة.');
      }

      setShowRequestModal(false);
      setEditingRequestId(null);
      await loadRequests();
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    } finally {
      setSubmittingReq(false);
    }
  }

  function requestDeletePendingRequest(req) {
    setConfirmDialog({
      title: 'تأكيد حذف الطلب',
      message: `هل تريد حذف طلب "${req.title}"؟`,
      confirmLabel: 'حذف',
      onConfirm: async () => {
        setConfirmDialog(null);
        setErrorMsg('');
        const { error } = await supabase
          .from('product_requests')
          .delete()
          .eq('id', req.id)
          .eq('status', 'pending');
        if (error) {
          setErrorMsg(error.message);
          showToast(error.message, 'error');
          return;
        }
        if (req.image_url) {
          await removeStorageFileByUrl(req.image_url);
        }
        await loadRequests();
        showToast('تم حذف الطلب.');
      },
    });
  }

  async function handleReviewRequest(req, nextStatus) {
    setErrorMsg('');
    const note = (rejectNotes[req.id] || '').trim() || null;
    try {
      if (nextStatus === 'approved') {
        const { error: insertError } = await supabase.from('products').insert({
          title: req.title,
          category: req.category,
          brand: req.brand,
          model_compat: req.model_compat,
          price: req.price,
          stock_status: 'in_stock',
          image_url: req.image_url,
          created_by: session.user.id,
        });
        if (insertError) throw insertError;
      }

      const { error: updateError } = await supabase
        .from('product_requests')
        .update({
          status: nextStatus,
          admin_note: nextStatus === 'rejected' ? note : null,
          reviewed_by: session.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', req.id);

      if (updateError) throw updateError;
      await Promise.all([loadProducts(), loadRequests()]);
      showToast(nextStatus === 'approved' ? 'تم قبول ونشر المنتج.' : 'تم رفض الطلب.');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error');
    }
  }

  function getCategoryLabel(value) {
    return CATEGORIES.find((c) => c.value === value)?.label || value;
  }

  if (loadingAuth) {
    return <div className="loading">جاري التحميل...</div>;
  }

  if (!session) {
    return (
      <>
        {toast && (
          <div className={`toast toast-${toast.type}`} role="status">
            {toast.message}
          </div>
        )}
        <AuthScreen
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          canInstall={canInstall}
          onInstallApp={async () => {
            const accepted = await installApp();
            if (accepted) showToast('تم تثبيت التطبيق على جهازك.');
          }}
          isValidPersonName={isValidPersonName}
          adminDisplayName={ADMIN_DISPLAY_NAME}
          logoSrc={LOGO_SRC}
          onToast={showToast}
        />
      </>
    );
  }

  const activePeer = peersMap.get(activePeerId);
  const activePeerLabel = getPeerLabel(activePeer) || ADMIN_DISPLAY_NAME;
  const isInsideThread = tab === 'chat' && Boolean(activePeerId);
  const ordersBadgeCount = isAdmin ? orders.length : cartCount;

  return (
    <div className="app">
      {toast && (
        <div className={`toast toast-${toast.type}`} role="status">
          {toast.message}
        </div>
      )}

      <header className="topbar" dir="rtl">
        <div className="topbar-right">
          <BrandLogo compact />

          <button
            type="button"
            className={`profile-pill ${tab === 'profile' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('profile');
              setActivePeerId('');
              setMobileChatOpen(false);
            }}
          >
            <span className="profile-avatar">
              {(isAdmin
                ? ADMIN_DISPLAY_NAME
                : profileForm.full_name || session.user.email || 'م'
              )
                .trim()
                .slice(0, 1)}
            </span>
            <span className="profile-meta">
              <strong>
                {isAdmin
                  ? 'حساب الإدارة'
                  : profileForm.full_name?.trim() || 'حسابي'}
              </strong>
              <small>{isAdmin ? ADMIN_DISPLAY_NAME : 'البروفايل'}</small>
            </span>
          </button>

          {canInstall && (
            <button
              type="button"
              className="btn-accent"
              onClick={async () => {
                const accepted = await installApp();
                if (accepted) showToast('تم تثبيت التطبيق على جهازك.');
              }}
            >
              تثبيت التطبيق
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>

          <button
            type="button"
            className="btn-danger-outline topbar-logout"
            onClick={handleLogout}
          >
            خروج
          </button>
        </div>

        <nav className="tabs">
          <button
            type="button"
            className={tab === 'products' ? 'tab-active' : 'tab-ghost'}
            onClick={() => {
              setTab('products');
              setActivePeerId('');
              setMobileChatOpen(false);
            }}
          >
            المنتجات
          </button>

          <button
            type="button"
            className={tab === 'orders' ? 'tab-active' : 'tab-ghost'}
            onClick={() => {
              setTab('orders');
              setActivePeerId('');
              setMobileChatOpen(false);
            }}
          >
            {isAdmin ? 'الطلبات' : 'السلة'}
            {ordersBadgeCount > 0 && <span className="nav-badge">{ordersBadgeCount}</span>}
          </button>

          {isAdmin ? (
            <>
              <button
                type="button"
                className={tab === 'admin_requests' ? 'tab-active' : 'tab-ghost'}
                onClick={() => {
                  setTab('admin_requests');
                  setActivePeerId('');
                  setMobileChatOpen(false);
                }}
              >
                طلبات العرض
                {requests.filter((r) => r.status === 'pending').length > 0 && (
                  <span className="nav-badge">
                    {requests.filter((r) => r.status === 'pending').length}
                  </span>
                )}
              </button>
              <button
                type="button"
                className={tab === 'users' ? 'tab-active' : 'tab-ghost'}
                onClick={() => {
                  setTab('users');
                  setActivePeerId('');
                  setMobileChatOpen(false);
                }}
              >
                المستخدمون
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={tab === 'my_requests' ? 'tab-active' : 'tab-ghost'}
                onClick={() => {
                  setTab('my_requests');
                  setActivePeerId('');
                  setMobileChatOpen(false);
                }}
              >
                طلباتي
              </button>
              <button
                type="button"
                className="btn-accent topbar-cta"
                onClick={openNewRequestModal}
              >
                + طلب عرض
              </button>
            </>
          )}

          <button
            type="button"
            className={tab === 'chat' ? 'tab-active' : 'tab-ghost'}
            onClick={() => {
              setTab('chat');
              setActivePeerId('');
              setMobileChatOpen(false);
            }}
          >
            المحادثات
            {totalUnread > 0 && <span className="nav-badge">{totalUnread}</span>}
          </button>
        </nav>
      </header>

      {!hasValidUserName && tab !== 'profile' && (
        <div className="request-card" style={{ marginBottom: 12 }}>
          <span>اكتب اسمك الحقيقي في البروفايل عشان يظهر للإدارة في المحادثات.</span>
          <button type="button" className="btn-accent" onClick={() => setTab('profile')}>
            إكمال البروفايل
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="error-text" style={{ marginBottom: 12 }}>
          {errorMsg}
        </p>
      )}

      {isAdmin && tab === 'products' && (
        <form className="direct-form" onSubmit={handleDirectAdd}>
          <input
            placeholder="اسم القطعة"
            value={directForm.title}
            onChange={(e) => setDirectForm({ ...directForm, title: e.target.value })}
            required
          />
          <select
            value={directForm.category}
            onChange={(e) => setDirectForm({ ...directForm, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            placeholder="الماركة"
            value={directForm.brand}
            onChange={(e) => setDirectForm({ ...directForm, brand: e.target.value })}
          />
          <input
            placeholder="الموديلات المتوافقة"
            value={directForm.model_compat}
            onChange={(e) => setDirectForm({ ...directForm, model_compat: e.target.value })}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="السعر"
            value={directForm.price}
            onChange={(e) => setDirectForm({ ...directForm, price: e.target.value })}
            required
          />
          <select
            value={directForm.stock_status}
            onChange={(e) => setDirectForm({ ...directForm, stock_status: e.target.value })}
          >
            {STOCK_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          <label className="file-picker">
            {directPreview && (
              <img src={directPreview} alt="معاينة" className="file-picker-thumb" />
            )}
            <span>{directImage ? directImage.name : 'اختيار صورة'}</span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => setDirectImage(e.target.files?.[0] || null)}
            />
          </label>

          <button type="submit" disabled={submittingDirect}>
            {submittingDirect ? 'جاري الإضافة...' : 'إضافة مباشرة'}
          </button>
        </form>
      )}

      {tab === 'products' && (
        <ProductsTab
          products={products}
          loading={loadingProducts}
          categories={CATEGORIES}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          selectedBrand={selectedBrand}
          setSelectedBrand={setSelectedBrand}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          sortBy={sortBy}
          setSortBy={setSortBy}
          onResetFilters={resetFilters}
          onOpenProduct={openProductModal}
          onAddToCart={handleAddToCart}
          getCategoryLabel={getCategoryLabel}
        />
      )}

      {tab === 'orders' && (
        <OrdersTab
          isAdmin={isAdmin}
          cart={cart}
          productsById={productsById}
          profilesById={profilesById}
          onUpdateQty={handleUpdateCartQty}
          onCheckout={handleCheckout}
          checkingOut={checkingOut}
          orders={orders}
          onUpdateStatus={handleUpdateOrderStatus}
        />
      )}

      {isAdmin && tab === 'admin_requests' && (
        <section className="admin-panel">
          <h3>مراجعة طلبات عرض المنتجات</h3>
          <div className="requests-list">
            {requests.length === 0 && <p>لا توجد طلبات حالياً.</p>}
            {requests.map((r) => (
              <div className="request-card" key={r.id}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {r.image_url && <img className="thumb" src={r.image_url} alt={r.title} />}
                  <div>
                    <strong>{r.title}</strong>
                    <p>{[r.brand, r.model_compat].filter(Boolean).join(' • ')}</p>
                    <small>
                      {getCategoryLabel(r.category)} • السعر: {Number(r.price).toLocaleString()} ج.م
                      {r.notes ? ` — ${r.notes}` : ''}
                    </small>
                    {r.admin_note && (
                      <p className="error-text" style={{ marginTop: 4 }}>
                        سبب الرفض: {r.admin_note}
                      </p>
                    )}
                  </div>
                </div>
                <div className="actions" style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
                  <span className={`status status-${r.status}`}>
                    {STATUS_LABELS[r.status] || r.status}
                  </span>
                  {r.status === 'pending' && (
                    <>
                      <input
                        placeholder="سبب الرفض (اختياري)"
                        value={rejectNotes[r.id] || ''}
                        onChange={(e) =>
                          setRejectNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                      />
                      <div className="actions">
                        <button
                          type="button"
                          className="btn-success"
                          onClick={() => handleReviewRequest(r, 'approved')}
                        >
                          قبول ونشر
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => handleReviewRequest(r, 'rejected')}
                        >
                          رفض
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {isAdmin && tab === 'users' && (
        <section className="admin-panel">
          <div className="modal-header" style={{ marginBottom: 12 }}>
            <h3>حسابات المستخدمين ({filteredUsers.length})</h3>
            <button
              type="button"
              className="btn-secondary"
              disabled={loadingUsers}
              onClick={loadUsers}
            >
              {loadingUsers ? 'جاري التحديث...' : 'تحديث القائمة'}
            </button>
          </div>

          <div className="catalog-toolbar">
            <input
              type="search"
              placeholder="ابحث بالاسم، البريد، الهاتف، أو اسم المحل..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
            <div className="category-chips">
              <button
                type="button"
                className={userRoleFilter === 'all' ? 'chip active' : 'chip'}
                onClick={() => setUserRoleFilter('all')}
              >
                الكل ({usersList.length})
              </button>
              <button
                type="button"
                className={userRoleFilter === 'user' ? 'chip active' : 'chip'}
                onClick={() => setUserRoleFilter('user')}
              >
                مستخدمون
              </button>
              <button
                type="button"
                className={userRoleFilter === 'admin' ? 'chip active' : 'chip'}
                onClick={() => setUserRoleFilter('admin')}
              >
                إدارة
              </button>
              <button
                type="button"
                className={userRoleFilter === 'incomplete' ? 'chip active' : 'chip'}
                onClick={() => setUserRoleFilter('incomplete')}
              >
                بروفايل ناقص
              </button>
            </div>
          </div>

          <div className="requests-list">
            {filteredUsers.length === 0 && <p>لا توجد حسابات مطابقة.</p>}
            {filteredUsers.map((u) => (
              <div className="request-card" key={u.id}>
                <div>
                  <strong>{getPeerLabel(u)}</strong>
                  <p>{u.email || 'بريد غير مسجل'}</p>
                  <small>
                    {[u.phone, u.shop_name].filter(Boolean).join(' • ') || 'بدون هاتف أو محل'}
                  </small>
                </div>
                <div className="actions">
                  <span className={`status ${u.role === 'admin' ? 'status-approved' : 'status-pending'}`}>
                    {u.role === 'admin' ? ADMIN_DISPLAY_NAME : 'user'}
                  </span>
                  {u.id !== session.user.id && (
                    <button
                      type="button"
                      className="btn-accent"
                      onClick={() => {
                        setActivePeerId(u.id);
                        setTab('chat');
                        setMobileChatOpen(true);
                      }}
                    >
                      محادثة
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!isAdmin && tab === 'my_requests' && (
        <section className="my-requests">
          <h3>طلباتي</h3>
          <div className="requests-list">
            {requests.length === 0 && <p>لم ترسل أي طلبات بعد.</p>}
            {requests.map((r) => (
              <div className="request-card" key={r.id}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {r.image_url && <img className="thumb" src={r.image_url} alt={r.title} />}
                  <div>
                    <strong>{r.title}</strong>
                    <small>
                      {getCategoryLabel(r.category)} • السعر المقترح:{' '}
                      {Number(r.price).toLocaleString()} ج.م
                    </small>
                    {r.admin_note && (
                      <p className="error-text" style={{ marginTop: 4 }}>
                        ملاحظة الإدارة: {r.admin_note}
                      </p>
                    )}
                  </div>
                </div>
                <div className="actions">
                  <span className={`status status-${r.status}`}>
                    {STATUS_LABELS[r.status] || r.status}
                  </span>
                  {r.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => openEditRequestModal(r)}
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => requestDeletePendingRequest(r)}
                      >
                        حذف
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'chat' && (
        <section className="wa-shell">
          {!hasValidUserName ? (
            <div className="wa-gate">
              <BrandLogo />
              <h3>إكمال البروفايل مطلوب</h3>
              <p>يجب إدخال اسم شخص حقيقي في البروفايل قبل بدء المحادثات.</p>
              <button type="button" className="btn-accent" onClick={() => setTab('profile')}>
                الذهاب إلى البروفايل
              </button>
            </div>
          ) : (
            <div className={`wa-layout ${mobileChatOpen && isInsideThread ? 'wa-chat-open' : ''}`}>
              <aside className="wa-sidebar">
                <div className="wa-sidebar-header">
                  <strong>{isAdmin ? 'المحادثات' : `تواصل مع ${ADMIN_DISPLAY_NAME}`}</strong>
                  <button
                    type="button"
                    className="btn-secondary wa-mini-btn"
                    disabled={loadingPeers}
                    onClick={() => {
                      loadChatPeers();
                      loadLastMessages();
                    }}
                  >
                    {loadingPeers ? '...' : 'تحديث'}
                  </button>
                </div>

                {isAdmin && (
                  <div className="wa-search">
                    <input
                      type="search"
                      placeholder="ابحث في المحادثات..."
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                    />
                  </div>
                )}

                <div className="wa-list">
                  {sortedFilteredPeers.length === 0 && (
                    <div className="wa-empty">لا توجد محادثات مطابقة.</div>
                  )}
                  {sortedFilteredPeers.map((peer) => {
                    const label = getPeerLabel(peer);
                    const last = lastMsgByPeer[peer.id];
                    const unread = unreadBySender[peer.id] || 0;
                    const isActive = activePeerId === peer.id;

                    return (
                      <button
                        key={peer.id}
                        type="button"
                        className={`wa-peer ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          setActivePeerId(peer.id);
                          setMobileChatOpen(true);
                        }}
                      >
                        <span className="wa-avatar">{label.slice(0, 1)}</span>
                        <span className="wa-peer-body">
                          <span className="wa-peer-top">
                            <strong className="wa-peer-name">{label}</strong>
                            {last?.created_at && (
                              <span className="wa-time">{formatMessageTime(last.created_at)}</span>
                            )}
                          </span>
                          <span className="wa-peer-bottom">
                            <span className="wa-preview">
                              {last?.body || (last?.image_url ? 'صورة مرفقة' : 'اضغط لبدء المحادثة')}
                            </span>
                            {unread > 0 && <span className="wa-unread">{unread}</span>}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              <div className="wa-thread">
                {!isInsideThread ? (
                  <ChatBrandIdleCard
                    hasPeers={sortedFilteredPeers.length > 0}
                    onOpenLatest={() => {
                      setActivePeerId(sortedFilteredPeers[0].id);
                      setMobileChatOpen(true);
                    }}
                  />
                ) : (
                  <>
                    <div className="wa-thread-header">
                      <button
                        type="button"
                        className="btn-secondary wa-back-btn"
                        onClick={() => {
                          setMobileChatOpen(false);
                          setActivePeerId('');
                        }}
                      >
                        ← رجوع
                      </button>
                      <span className="wa-avatar">{activePeerLabel.slice(0, 1)}</span>
                      <strong className="wa-thread-title">{activePeerLabel}</strong>
                    </div>

                    <div className="wa-messages">
                      {loadingMessages && <div className="wa-empty">جاري تحميل الرسائل...</div>}
                      {!loadingMessages && messages.length === 0 && (
                        <div className="wa-empty">ابدأ المحادثة الآن</div>
                      )}
                      {messages.map((m) => {
                        const mine = m.sender_id === session.user.id;
                        const linkedProd = m.product_id ? productsById.get(m.product_id) : null;
                        return (
                          <div
                            key={m.id}
                            className={`wa-msg-row ${mine ? 'is-mine' : 'is-theirs'}`}
                          >
                            <div className="wa-msg-bubble">
                              {linkedProd && (
                                <small style={{ display: 'block', color: 'var(--accent)', marginBottom: 4 }}>
                                  منتج: {linkedProd.title}
                                </small>
                              )}
                              {m.image_url && (
                                <img src={m.image_url} alt="مرفق" className="wa-msg-img" />
                              )}
                              {m.body && <div className="wa-msg-text">{m.body}</div>}
                              <div className="wa-msg-meta">
                                {formatMessageTime(m.created_at)}
                                {mine ? (m.read_at ? ' • تمت القراءة' : ' • مرسلة') : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>

                    <form onSubmit={handleSendMessage} className="wa-composer" style={{ flexWrap: 'wrap' }}>
                      {chatPreview && (
                        <div className="file-picker" style={{ padding: '4px 8px' }}>
                          <img src={chatPreview} alt="معاينة" className="file-picker-thumb" />
                          <button
                            type="button"
                            className="btn-secondary wa-mini-btn"
                            onClick={() => setChatImage(null)}
                          >
                            إزالة
                          </button>
                        </div>
                      )}

                      <select
                        value={linkedProductId}
                        onChange={(e) => setLinkedProductId(e.target.value)}
                        style={{ width: 'auto', maxWidth: 210 }}
                      >
                        <option value="">ربط بمنتج (اختياري)</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>

                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setChatImage(e.target.files?.[0] || null)}
                        style={{ width: 'auto', maxWidth: 190 }}
                      />

                      <input
                        type="text"
                        placeholder="اكتب رسالة..."
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                      />

                      <button type="submit" disabled={sendingMsg || (!chatText.trim() && !chatImage)}>
                        {sendingMsg ? '...' : 'إرسال'}
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'profile' && (
        <section className="admin-panel" style={{ display: 'grid', gap: 24 }}>
          <div>
            <h3>البروفايل</h3>
            <form onSubmit={handleSaveProfile} className="modal-form" style={{ maxWidth: 480 }}>
              <input value={session.user.email || ''} disabled />
              <input
                placeholder={isAdmin ? 'اسم الإدارة' : 'الاسم الكامل (اسم شخص)'}
                value={isAdmin ? ADMIN_DISPLAY_NAME : profileForm.full_name}
                disabled={isAdmin}
                required
                onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
              />
              <input
                placeholder="رقم الهاتف"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              />
              {!isAdmin && (
                <input
                  placeholder="اسم المحل / الورشة (اختياري)"
                  value={profileForm.shop_name}
                  onChange={(e) => setProfileForm({ ...profileForm, shop_name: e.target.value })}
                />
              )}
              {profileError && <p className="error-text">{profileError}</p>}
              {profileMsg && (
                <p style={{ color: 'var(--success)', fontWeight: 700 }}>{profileMsg}</p>
              )}
              <button type="submit" disabled={savingProfile}>
                {savingProfile ? 'جاري الحفظ...' : 'حفظ البروفايل'}
              </button>
            </form>
          </div>

          <div>
            <h3>تغيير كلمة المرور داخل التطبيق</h3>
            <form onSubmit={handleUpdatePassword} className="modal-form" style={{ maxWidth: 480 }}>
              <input
                type="password"
                placeholder="كلمة المرور الجديدة (6 أحرف فأكثر)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
              />
              {passwordError && <p className="error-text">{passwordError}</p>}
              {passwordMsg && (
                <p style={{ color: 'var(--success)', fontWeight: 700 }}>{passwordMsg}</p>
              )}
              <button type="submit" className="btn-accent" disabled={updatingPassword}>
                {updatingPassword ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
              </button>
            </form>
          </div>
        </section>
      )}

      {selectedProduct && (
        <div
          className="modal"
          onClick={() => {
            setSelectedProduct(null);
            setIsEditingProduct(false);
          }}
        >
          <div className="detail-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{isEditingProduct ? 'تعديل المنتج' : selectedProduct.title}</h3>
              <button
                type="button"
                className="close-btn"
                onClick={() => {
                  setSelectedProduct(null);
                  setIsEditingProduct(false);
                }}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            {!isEditingProduct ? (
              <>
                {selectedProduct.image_url ? (
                  <img className="detail-img" src={selectedProduct.image_url} alt={selectedProduct.title} />
                ) : (
                  <div className="img-placeholder detail-img">لا توجد صورة</div>
                )}

                <div className="detail-meta">
                  <span className="cat-tag">{getCategoryLabel(selectedProduct.category)}</span>
                  <strong className="detail-price">
                    {Number(selectedProduct.price).toLocaleString()} ج.م
                  </strong>
                </div>

                <div className="detail-specs">
                  <div>
                    <span>الماركة:</span>
                    <strong>{selectedProduct.brand || 'غير محدد'}</strong>
                  </div>
                  <div>
                    <span>الموديلات المتوافقة:</span>
                    <strong>{selectedProduct.model_compat || 'متوافق مع أجهزة متعددة'}</strong>
                  </div>
                </div>

                <div className="modal-actions">
                  {!isAdmin && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleAskAboutProduct(selectedProduct)}
                      >
                        تواصل بخصوص المنتج
                      </button>
                      <button
                        type="button"
                        className="btn-success"
                        disabled={selectedProduct.stock_status === 'out_of_stock'}
                        onClick={() => {
                          handleAddToCart(selectedProduct);
                          setSelectedProduct(null);
                        }}
                      >
                        أضف إلى السلة
                      </button>
                    </>
                  )}
                  {isAdmin && (
                    <>
                      <button type="button" className="btn-accent" onClick={() => setIsEditingProduct(true)}>
                        تعديل المنتج
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        disabled={deletingProduct}
                        onClick={() => requestDeleteProduct(selectedProduct)}
                      >
                        {deletingProduct ? 'جاري الحذف...' : 'حذف المنتج'}
                      </button>
                    </>
                  )}
                  <button type="button" className="btn-secondary" onClick={() => setSelectedProduct(null)}>
                    إغلاق
                  </button>
                </div>
              </>
            ) : (
              <form className="modal-form" onSubmit={handleSaveProductEdit}>
                <input
                  placeholder="اسم القطعة"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  required
                />
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="الماركة"
                  value={editForm.brand}
                  onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                />
                <input
                  placeholder="الموديلات المتوافقة"
                  value={editForm.model_compat}
                  onChange={(e) => setEditForm({ ...editForm, model_compat: e.target.value })}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="السعر"
                  value={editForm.price}
                  onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                  required
                />
                <select
                  value={editForm.stock_status}
                  onChange={(e) => setEditForm({ ...editForm, stock_status: e.target.value })}
                >
                  {STOCK_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <input type="file" accept="image/*" onChange={(e) => setEditImage(e.target.files?.[0] || null)} />
                <div className="modal-actions">
                  <button type="submit" disabled={savingEdit}>
                    {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setIsEditingProduct(false)}>
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {showRequestModal && (
        <div className="modal" onClick={() => setShowRequestModal(false)}>
          <div className="detail-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingRequestId ? 'تعديل طلب المنتج' : 'طلب عرض منتج جديد'}</h3>
              <button
                type="button"
                className="close-btn"
                onClick={() => setShowRequestModal(false)}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            <form className="modal-form" onSubmit={handleSubmitRequest}>
              <input
                placeholder="اسم القطعة"
                value={reqForm.title}
                onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })}
                required
              />
              <select
                value={reqForm.category}
                onChange={(e) => setReqForm({ ...reqForm, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                placeholder="الماركة"
                value={reqForm.brand}
                onChange={(e) => setReqForm({ ...reqForm, brand: e.target.value })}
              />
              <input
                placeholder="الموديلات المتوافقة"
                value={reqForm.model_compat}
                onChange={(e) => setReqForm({ ...reqForm, model_compat: e.target.value })}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="السعر المقترح"
                value={reqForm.price}
                onChange={(e) => setReqForm({ ...reqForm, price: e.target.value })}
                required
              />
              <textarea
                placeholder="ملاحظات إضافية"
                value={reqForm.notes}
                onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })}
              />
              <input type="file" accept="image/*" onChange={(e) => setReqImage(e.target.files?.[0] || null)} />
              <div className="modal-actions">
                <button type="submit" disabled={submittingReq}>
                  {submittingReq ? 'جاري الحفظ...' : editingRequestId ? 'حفظ التعديل' : 'إرسال الطلب'}
                </button>
                <button type="button" className="btn-secondary" onClick={() => setShowRequestModal(false)}>
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDialog && (
        <div className="modal" onClick={() => setConfirmDialog(null)}>
          <div className="detail-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{confirmDialog.title}</h3>
              <button
                type="button"
                className="close-btn"
                onClick={() => setConfirmDialog(null)}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>
            <p className="muted">{confirmDialog.message}</p>
            <div className="modal-actions">
              <button type="button" className="btn-danger" onClick={confirmDialog.onConfirm}>
                {confirmDialog.confirmLabel || 'تأكيد'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setConfirmDialog(null)}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}