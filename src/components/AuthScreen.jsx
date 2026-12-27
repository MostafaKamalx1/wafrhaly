import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const SAVED_EMAIL_KEY = 'wafrhaly_saved_email';

function translateAuthError(message = '') {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (m.includes('email not confirmed')) {
    return 'لم يتم تأكيد البريد الإلكتروني بعد. راجع صندوق الوارد أو الرسائل غير المرغوب فيها.';
  }
  if (m.includes('user already registered')) {
    return 'هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول.';
  }
  if (m.includes('password should be at least')) {
    return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
  }
  if (m.includes('rate limit')) {
    return 'تمت محاولات كثيرة في وقت قصير. انتظر قليلاً ثم أعد المحاولة.';
  }
  return message || 'حدث خطأ أثناء المصادقة.';
}

function getPasswordStrength(password) {
  if (!password) return { score: 0, label: '', className: '' };
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { score: 1, label: 'ضعيفة', className: 'strength-weak' };
  if (score <= 2) return { score: 2, label: 'متوسطة', className: 'strength-medium' };
  return { score: 3, label: 'قوية', className: 'strength-strong' };
}

export default function AuthScreen({
  theme,
  onToggleTheme,
  canInstall,
  onInstallApp,
  isValidPersonName,
  adminDisplayName,
  logoSrc,
  onToast,
}) {
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [signupName, setSignupName] = useState('');
  const [phone, setPhone] = useState('');
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState(() => localStorage.getItem(SAVED_EMAIL_KEY) || '');
  const [rememberEmail, setRememberEmail] = useState(() =>
    Boolean(localStorage.getItem(SAVED_EMAIL_KEY))
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const [authError, setAuthError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const strength = getPasswordStrength(password);

  useEffect(() => {
    if (rememberEmail && email.trim()) {
      localStorage.setItem(SAVED_EMAIL_KEY, email.trim());
    } else if (!rememberEmail) {
      localStorage.removeItem(SAVED_EMAIL_KEY);
    }
  }, [rememberEmail, email]);

  function handleKeyEvent(e) {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    setInfoMsg('');
    setNeedsConfirm(false);
    setAuthLoading(true);

    const cleanEmail = email.trim();
    const { error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    setAuthLoading(false);

    if (error) {
      setAuthError(translateAuthError(error.message));
      setNeedsConfirm(error.message.toLowerCase().includes('email not confirmed'));
    } else {
      onToast?.('مرحباً بك في وفرهالي!');
    }
  }

  async function handleSignUp(e) {
    e.preventDefault();
    setAuthError('');
    setInfoMsg('');
    setNeedsConfirm(false);

    const cleanName = signupName.trim();
    if (!isValidPersonName(cleanName)) {
      setAuthError('من فضلك اكتب اسم شخص حقيقي (ثنائي أو كامل) ولا تستخدم اسم الإدارة.');
      return;
    }

    setAuthLoading(true);
    const cleanEmail = email.trim();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: cleanName,
          phone: phone.trim() || null,
          shop_name: shopName.trim() || null,
        },
      },
    });

    if (!error && data?.user?.id) {
      await supabase
        .from('profiles')
        .update({
          full_name: cleanName,
          phone: phone.trim() || null,
          shop_name: shopName.trim() || null,
        })
        .eq('id', data.user.id);
    }

    setAuthLoading(false);

    if (error) {
      setAuthError(translateAuthError(error.message));
    } else if (!data.session) {
      setNeedsConfirm(true);
      setInfoMsg('تم إنشاء الحساب، راجع بريدك الإلكتروني لتأكيد الحساب.');
    } else {
      onToast?.('تم إنشاء الحساب وتسجيل الدخول بنجاح.');
    }
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    setAuthError('');
    setInfoMsg('');
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthError('اكتب البريد الإلكتروني أولاً.');
      return;
    }
    setAuthLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    setAuthLoading(false);

    if (error) {
      setAuthError(translateAuthError(error.message));
    } else {
      setInfoMsg('تم إرسال رابط إعادة التعيين. بعد فتحه يمكنك تغيير كلمة المرور من البروفايل.');
    }
  }

  async function handleResendConfirmation() {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthError('اكتب البريد الإلكتروني أولاً.');
      return;
    }
    setAuthError('');
    setInfoMsg('');
    setAuthLoading(true);

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
    });
    setAuthLoading(false);

    if (error) {
      setAuthError(translateAuthError(error.message));
    } else {
      setInfoMsg('تم إرسال رابط التفعيل مرة أخرى، تحقق من Inbox أو Spam.');
    }
  }

  return (
    <div className="auth-wrapper">
      <form
        className="auth-card"
        onSubmit={
          authMode === 'login'
            ? handleLogin
            : authMode === 'signup'
            ? handleSignUp
            : handleForgotPassword
        }
      >
        <div className="modal-header">
          <div className="brand-logo">
            {!logoFailed ? (
              <img
                src={logoSrc}
                alt={adminDisplayName}
                className="brand-logo-img"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <span className="brand-mark" aria-hidden="true">و</span>
            )}
            <span className="brand-text">
              <strong>{adminDisplayName}</strong>
              <small>سوق قطع الغيار والشاشات</small>
            </span>
          </div>

          <div className="actions">
            {canInstall && (
              <button type="button" className="btn-accent wa-mini-btn" onClick={onInstallApp}>
                تثبيت
              </button>
            )}
            <button type="button" className="btn-secondary wa-mini-btn" onClick={onToggleTheme}>
              {theme === 'dark' ? 'فاتح' : 'داكن'}
            </button>
          </div>
        </div>

        <div className="auth-segmented" role="tablist">
          <button
            type="button"
            className={authMode === 'login' ? 'auth-seg-btn active' : 'auth-seg-btn'}
            onClick={() => {
              setAuthMode('login');
              setAuthError('');
              setInfoMsg('');
            }}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            className={authMode === 'signup' ? 'auth-seg-btn active' : 'auth-seg-btn'}
            onClick={() => {
              setAuthMode('signup');
              setAuthError('');
              setInfoMsg('');
            }}
          >
            حساب جديد
          </button>
        </div>

        {authMode === 'forgot' && (
          <p className="muted">
            أدخل بريدك الإلكتروني وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.
          </p>
        )}

        {authMode === 'signup' && (
          <>
            <div className="auth-field">
              <label htmlFor="signup-name">الاسم الكامل</label>
              <input
                id="signup-name"
                type="text"
                placeholder="مثال: أحمد محمود"
                value={signupName}
                onChange={(e) => setSignupName(e.target.value)}
                required
              />
            </div>

            <div className="auth-row-2">
              <div className="auth-field">
                <label htmlFor="signup-phone">رقم الهاتف (اختياري)</label>
                <input
                  id="signup-phone"
                  type="tel"
                  placeholder="01xxxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="auth-field">
                <label htmlFor="signup-shop">اسم المحل / الورشة</label>
                <input
                  id="signup-shop"
                  type="text"
                  placeholder="اختياري"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </div>
            </div>
          </>
        )}

        <div className="auth-field">
          <label htmlFor="auth-email">البريد الإلكتروني</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setNeedsConfirm(false);
              setInfoMsg('');
            }}
            required
          />
        </div>

        {authMode !== 'forgot' && (
          <div className="auth-field">
            <label htmlFor="auth-password">كلمة المرور</label>
            <div className="password-box">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                placeholder="6 أحرف على الأقل"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={handleKeyEvent}
                onKeyUp={handleKeyEvent}
                required
                minLength={6}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {showPassword ? 'إخفاء' : 'إظهار'}
              </button>
            </div>

            {capsLockOn && (
              <small className="caps-warning">تنبيه: زر Caps Lock مفعّل</small>
            )}

            {authMode === 'signup' && password.length > 0 && (
              <div className="password-strength">
                <div className="strength-bars">
                  <span className={strength.score >= 1 ? strength.className : ''} />
                  <span className={strength.score >= 2 ? strength.className : ''} />
                  <span className={strength.score >= 3 ? strength.className : ''} />
                </div>
                <small>قوة كلمة المرور: {strength.label}</small>
              </div>
            )}
          </div>
        )}

        {authMode === 'login' && (
          <div className="auth-meta-row">
            <label className="auth-check">
              <input
                type="checkbox"
                checked={rememberEmail}
                onChange={(e) => setRememberEmail(e.target.checked)}
              />
              <span>تذكر البريد الإلكتروني</span>
            </label>

            <button
              type="button"
              className="auth-link-btn"
              onClick={() => {
                setAuthMode('forgot');
                setAuthError('');
                setInfoMsg('');
              }}
            >
              نسيت كلمة المرور؟
            </button>
          </div>
        )}

        {authError && <p className="error-text">{authError}</p>}
        {infoMsg && <p className="auth-info">{infoMsg}</p>}

        <button type="submit" disabled={authLoading}>
          {authLoading
            ? 'جاري التنفيذ...'
            : authMode === 'login'
            ? 'دخول'
            : authMode === 'signup'
            ? 'إنشاء الحساب'
            : 'إرسال رابط الاستعادة'}
        </button>

        {authMode === 'forgot' && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setAuthMode('login');
              setAuthError('');
              setInfoMsg('');
            }}
          >
            العودة لتسجيل الدخول
          </button>
        )}

        {needsConfirm && (
          <button
            type="button"
            className="btn-accent"
            onClick={handleResendConfirmation}
            disabled={authLoading}
          >
            إعادة إرسال رابط التفعيل
          </button>
        )}
      </form>
    </div>
  );
}