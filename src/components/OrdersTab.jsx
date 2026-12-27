import { useMemo } from 'react';

const ORDER_STATUS_LABELS = {
  new: 'جديد',
  processing: 'قيد التجهيز',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
};

const ORDER_STATUS_OPTIONS = ['new', 'processing', 'delivered', 'cancelled'];

export default function OrdersTab({
  isAdmin,
  cart = [],
  productsById,
  profilesById,
  onUpdateQty,
  onCheckout,
  checkingOut = false,
  orders = [],
  onUpdateStatus,
}) {
  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.price) * (item.qty || 1), 0),
    [cart]
  );

  const hasOutOfStockInCart = useMemo(() => {
    if (!productsById) return false;
    return cart.some((item) => productsById.get(item.id)?.stock_status === 'out_of_stock');
  }, [cart, productsById]);

  const deliveredRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'delivered')
        .reduce((sum, o) => sum + Number(o.total_price || 0), 0),
    [orders]
  );

  return (
    <section className="admin-panel" style={{ display: 'grid', gap: 20 }}>
      {!isAdmin && (
        <div>
          <h3>سلة المشتريات ({cart.length})</h3>

          {hasOutOfStockInCart && (
            <p className="error-text" style={{ marginBottom: 10 }}>
              تنبيه: يوجد منتج في السلة أصبح غير متوفر حالياً، يرجى إزالته قبل إتمام الطلب.
            </p>
          )}

          {cart.length === 0 ? (
            <p className="muted">السلة فارغة حالياً.</p>
          ) : (
            <div className="requests-list">
              {cart.map((item) => {
                const liveProd = productsById?.get(item.id);
                const isOut = liveProd?.stock_status === 'out_of_stock';
                const isLow = liveProd?.stock_status === 'low_stock';

                return (
                  <div className="request-card" key={item.id}>
                    <div>
                      <strong>{item.title}</strong>
                      <p>
                        {Number(item.price).toLocaleString()} ج.م للقطعة
                        {isOut && <span className="status status-rejected" style={{ marginRight: 8 }}>غير متوفر</span>}
                        {!isOut && isLow && <span className="status status-pending" style={{ marginRight: 8 }}>كمية محدودة</span>}
                      </p>
                    </div>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onUpdateQty?.(item.id, (item.qty || 1) - 1)}
                      >
                        -
                      </button>
                      <strong>{item.qty || 1}</strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isOut}
                        onClick={() => onUpdateQty?.(item.id, (item.qty || 1) + 1)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="btn-danger-outline"
                        onClick={() => onUpdateQty?.(item.id, 0)}
                      >
                        إزالة
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="request-card">
                <strong>الإجمالي: {cartTotal.toLocaleString()} ج.م</strong>
                <button
                  type="button"
                  className="btn-success"
                  disabled={checkingOut || hasOutOfStockInCart}
                  onClick={onCheckout}
                >
                  {checkingOut ? 'جاري تأكيد الطلب...' : 'تأكيد الطلب'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <div className="modal-header" style={{ marginBottom: 12 }}>
          <h3>{isAdmin ? 'إدارة الطلبات' : 'طلباتي السابقة'}</h3>
          {isAdmin && (
            <span className="badge">
              إجمالي المُسلَّم: {deliveredRevenue.toLocaleString()} ج.م
            </span>
          )}
        </div>

        {orders.length === 0 ? (
          <p className="muted">لا توجد طلبات مسجلة حتى الآن.</p>
        ) : (
          <div className="requests-list">
            {orders.map((order) => {
              const buyer = profilesById?.get(order.buyer_id);
              return (
                <div className="request-card" key={order.id}>
                  <div>
                    <strong>طلب #{String(order.id).slice(0, 8)}</strong>
                    {isAdmin && buyer && (
                      <p>
                        العميل: {buyer.full_name || buyer.shop_name || buyer.email || order.buyer_id}
                        {buyer.phone ? ` • ${buyer.phone}` : ''}
                      </p>
                    )}
                    <p>الإجمالي: {Number(order.total_price || 0).toLocaleString()} ج.م</p>
                    {Array.isArray(order.order_items) && order.order_items.length > 0 && (
                      <small>
                        {order.order_items
                          .map((it) => `${it.title_snapshot} ×${it.quantity}`)
                          .join(' ، ')}
                      </small>
                    )}
                  </div>

                  <div className="actions">
                    <span className={`status status-${order.status}`}>
                      {ORDER_STATUS_LABELS[order.status] || order.status}
                    </span>
                    {isAdmin && onUpdateStatus && (
                      <select
                        value={order.status}
                        onChange={(e) => onUpdateStatus(order.id, e.target.value)}
                        style={{ width: 'auto' }}
                      >
                        {ORDER_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {ORDER_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}