import { useMemo } from 'react';

const STOCK_BADGES = {
  in_stock: { label: 'متوفر', className: 'status-approved' },
  low_stock: { label: 'كمية محدودة', className: 'status-pending' },
  out_of_stock: { label: 'غير متوفر', className: 'status-rejected' },
};

export default function ProductsTab({
  products,
  loading = false,
  categories,
  searchQuery,
  setSearchQuery,
  selectedCategory,
  setSelectedCategory,
  selectedBrand,
  setSelectedBrand,
  maxPrice,
  setMaxPrice,
  sortBy = 'newest',
  setSortBy,
  onResetFilters,
  onOpenProduct,
  onAddToCart,
  getCategoryLabel,
}) {
  const brands = useMemo(() => {
    const set = new Set(
      (products || [])
        .map((p) => (p.brand || '').trim())
        .filter(Boolean)
    );
    return ['all', ...Array.from(set)];
  }, [products]);

  const hasActiveFilters =
    Boolean((searchQuery || '').trim()) ||
    selectedCategory !== 'all' ||
    selectedBrand !== 'all' ||
    maxPrice !== '' ||
    sortBy !== 'newest';

  const filteredProducts = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    const limit = maxPrice !== '' ? Number(maxPrice) : null;

    const list = (products || []).filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) {
        return false;
      }
      if (selectedBrand !== 'all' && (p.brand || '') !== selectedBrand) {
        return false;
      }
      if (limit !== null && !Number.isNaN(limit) && Number(p.price) > limit) {
        return false;
      }
      if (!q) return true;

      const hay = [p.title, p.brand, p.model_compat, getCategoryLabel?.(p.category)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const stockRank = { in_stock: 0, low_stock: 1, out_of_stock: 2 };

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return Number(a.price) - Number(b.price);
      if (sortBy === 'price_desc') return Number(b.price) - Number(a.price);
      if (sortBy === 'stock_first') {
        const diff = (stockRank[a.stock_status] ?? 9) - (stockRank[b.stock_status] ?? 9);
        if (diff !== 0) return diff;
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }, [products, searchQuery, selectedCategory, selectedBrand, maxPrice, sortBy, getCategoryLabel]);

  return (
    <section className="catalog-section">
      <div className="catalog-toolbar">
        <div className="filters-row">
          <input
            type="search"
            placeholder="ابحث عن قطعة، ماركة، أو موديل..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          <select
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
          >
            <option value="all">كل الماركات</option>
            {brands
              .filter((b) => b !== 'all')
              .map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
          </select>

          <input
            type="number"
            min="0"
            step="1"
            placeholder="أقصى سعر (ج.م)"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
          />

          {setSortBy && (
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">الأحدث</option>
              <option value="stock_first">المتوفر أولاً</option>
              <option value="price_asc">الأقل سعراً</option>
              <option value="price_desc">الأعلى سعراً</option>
            </select>
          )}
        </div>

        <div className="category-chips">
          <button
            type="button"
            className={selectedCategory === 'all' ? 'chip active' : 'chip'}
            onClick={() => setSelectedCategory('all')}
          >
            الكل ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.value}
              type="button"
              className={selectedCategory === c.value ? 'chip active' : 'chip'}
              onClick={() => setSelectedCategory(c.value)}
            >
              {c.label}
            </button>
          ))}

          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              className="chip chip-reset"
              onClick={onResetFilters}
            >
              إعادة ضبط
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div className="card skeleton-card" key={idx}>
              <div className="skeleton-media" />
              <div className="card-body">
                <div className="skeleton-line w-40" />
                <div className="skeleton-line w-80" />
                <div className="skeleton-line w-60" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid">
          {filteredProducts.length === 0 && (
            <div className="empty-box">
              <p>لا توجد منتجات مطابقة للبحث أو الفلاتر الحالية.</p>
              {hasActiveFilters && onResetFilters && (
                <button type="button" className="btn-secondary" onClick={onResetFilters}>
                  عرض كل المنتجات
                </button>
              )}
            </div>
          )}

          {filteredProducts.map((p) => {
            const stock = STOCK_BADGES[p.stock_status] || STOCK_BADGES.in_stock;
            const isOut = p.stock_status === 'out_of_stock';

            return (
              <article className="card" key={p.id}>
                <div
                  className="card-media"
                  onClick={() => onOpenProduct?.(p)}
                  style={{ cursor: 'pointer' }}
                >
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.title} loading="lazy" />
                  ) : (
                    <div className="img-placeholder">
                      <span className="placeholder-icon" aria-hidden="true">🖼️</span>
                      <span>لا توجد صورة</span>
                    </div>
                  )}
                </div>

                <div className="card-body">
                  <div className="card-top">
                    <span className="cat-tag">{getCategoryLabel?.(p.category) || p.category}</span>
                    <span className={`status ${stock.className}`}>{stock.label}</span>
                  </div>

                  <h3 onClick={() => onOpenProduct?.(p)} style={{ cursor: 'pointer' }}>
                    {p.title}
                  </h3>

                  <p className="muted">
                    {[p.brand, p.model_compat].filter(Boolean).join(' • ') || 'متوافق مع أجهزة متعددة'}
                  </p>

                  <div className="card-footer">
                    <strong className="price">{Number(p.price).toLocaleString()} ج.م</strong>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onOpenProduct?.(p)}
                      >
                        التفاصيل
                      </button>
                      {onAddToCart && (
                        <button
                          type="button"
                          className={isOut ? 'btn-secondary' : 'btn-accent'}
                          disabled={isOut}
                          onClick={() => onAddToCart(p)}
                        >
                          {isOut ? 'غير متوفر' : 'أضف للسلة'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}