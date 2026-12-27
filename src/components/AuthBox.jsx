import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function AuthBox() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [msg, setMsg] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setMsg('');
    const action = isSignUp
      ? supabase.auth.signUp({ email, password })
      : supabase.auth.signInWithPassword({ email, password });
    const { error } = await action;
    if (error) setMsg(error.message);
  };

  return (
    <form onSubmit={submit} className="auth-card">
      <h2>{isSignUp ? 'حساب جديد' : 'تسجيل الدخول'}</h2>
      <input type="email" placeholder="البريد الإلكتروني" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input type="password" placeholder="كلمة المرور" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <button type="submit">{isSignUp ? 'إنشاء حساب' : 'دخول'}</button>
      <button type="button" onClick={() => setIsSignUp(!isSignUp)}>
        {isSignUp ? 'عندي حساب بالفعل' : 'مستخدم جديد'}
      </button>
      {msg && <p>{msg}</p>}
    </form>
  );
}