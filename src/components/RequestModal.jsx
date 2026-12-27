import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { uploadProductImage } from '../lib/uploadImage';

export default function RequestModal({ userId, onClose, onSubmitted }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('screens');
  const [brand, setBrand] = useState('');
  const [modelCompat, setModelCompat] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const imageUrl = imageFile ? await uploadProductImage(imageFile) : null;

      const { error: insertError } = await supabase
        .from('product_requests')
        .insert({
          requester_id: userId,
          title: title.trim(),
          category,
          brand: brand.trim() || null,
          model_compat: modelCompat.trim() || null,
          price: Number(price),
          notes: notes.trim() || null,
          image_url: imageUrl,
          status: 'pending',
        });

      if (insertError) throw insertError;

      onSubmitted?.();
      onClose();
    } catch (err) {
      setError(err.message || 'تعذر إرسال الطلب');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <h3>طلب عرض منتج جديد</h3>
      <form onSubmit={handleSubmit} className="modal-form">
        <input
          type="text"
          placeholder="اسم القطعة (مثال: شاشة AMOLED أصلية)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="screens">شاشات</option>
          <option value="batteries">بطاريات</option>
          <option value="charging_ports">فلاتات وشحن</option>
          <option value="spare_parts">قطع غيار أخرى</option>
        </select>

        <input
          type="text"
          placeholder="الماركة (مثال: Samsung / OPPO)"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
        />

        <input
          type="text"
          placeholder="الموديلات المتوافقة (مثال: A25 / A80)"
          value={modelCompat}
          onChange={(e) => setModelCompat(e.target.value)}
        />

        <input
          type="number"
          step="0.01"
          min="0"
          placeholder="السعر المقترح"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />

        <input
          type="file"
          accept="image/*"
          onChange={(e) => setImageFile(e.target.files?.[0] || null)}
        />

        <textarea
          placeholder="ملاحظات إضافية (الحالة، الضمان، التوافر)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error && <p className="error-text">{error}</p>}

        <div className="modal-actions">
          <button type="submit" disabled={loading}>
            {loading ? 'جاري الإرسال...' : 'إرسال الطلب'}
          </button>
          <button type="button" onClick={onClose} disabled={loading}>
            إلغاء
          </button>
        </div>
      </form>
    </div>
  );
}