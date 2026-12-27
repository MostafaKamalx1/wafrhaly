import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export default function AdminPanel({ adminId, onApproved }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  async function loadRequests() {
    setLoading(true);
    const { data, error } = await supabase
      .from('product_requests')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (!error) setRequests(data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadRequests();
  }, []);

  async function handleApprove(req) {
    setBusyId(req.id);
    try {
      const { error: prodError } = await supabase.from('products').insert({
        title: req.title,
        category: req.category,
        brand: req.brand,
        model_compat: req.model_compat,
        price: req.price,
        image_url: req.image_url,
        created_by: adminId,
      });
      if (prodError) throw prodError;

      const { error: reqError } = await supabase
        .from('product_requests')
        .update({
          status: 'approved',
          reviewed_by: adminId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', req.id);
      if (reqError) throw reqError;

      setRequests((prev) => prev.filter((item) => item.id !== req.id));
      onApproved?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(reqId) {
    setBusyId(reqId);
    try {
      const { error } = await supabase
        .from('product_requests')
        .update({
          status: 'rejected',
          reviewed_by: adminId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', reqId);
      if (!error) {
        setRequests((prev) => prev.filter((item) => item.id !== reqId));
      }
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p>جاري تحميل الطلبات...</p>;

  return (
    <section className="admin-panel">
      <h3>طلبات العرض المعلقة ({requests.length})</h3>
      {requests.length === 0 ? (
        <p>لا توجد طلبات معلقة حالياً.</p>
      ) : (
        <div className="requests-list">
          {requests.map((req) => (
            <div key={req.id} className="request-card">
              {req.image_url && (
                <img src={req.image_url} alt={req.title} className="thumb" />
              )}
              <div>
                <strong>{req.title}</strong>
                <p>
                  {req.brand || 'بدون ماركة'} — {req.model_compat || 'عام'} —{' '}
                  {req.price}
                </p>
                {req.notes && <small>{req.notes}</small>}
              </div>
              <div className="actions">
                <button
                  disabled={busyId === req.id}
                  onClick={() => handleApprove(req)}
                >
                  قبول ونشر
                </button>
                <button
                  disabled={busyId === req.id}
                  onClick={() => handleReject(req.id)}
                >
                  رفض
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}