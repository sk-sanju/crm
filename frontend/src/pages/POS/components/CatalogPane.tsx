import React, { useMemo } from 'react';
import { Empty, Input, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import type { PosCategory, PosProduct } from '../types';
import ProductCard from './ProductCard';

interface CatalogPaneProps {
  menu: PosCategory[];
  activeCategory: string;
  onChangeCategory: (id: string) => void;
  search: string;
  onChangeSearch: (value: string) => void;
  currency: string;
  cartQtyByProduct?: Record<string, number>;
  onAdd: (product: PosProduct) => void;
  columns: number;
  compact?: boolean;
}

const CatalogPane: React.FC<CatalogPaneProps> = ({
  menu,
  activeCategory,
  onChangeCategory,
  search,
  onChangeSearch,
  currency,
  cartQtyByProduct = {},
  onAdd,
  columns,
  compact,
}) => {
  const allProducts = useMemo(() => menu.flatMap((category) => category.products.map((product) => ({ ...product, __icon: category.icon }))), [menu]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (term) {
      return allProducts.filter(
        (product) =>
          product.name.toLowerCase().includes(term) ||
          (product.sku || '').toLowerCase().includes(term) ||
          (product.description || '').toLowerCase().includes(term)
      );
    }
    if (activeCategory === '__all__') return allProducts;
    const category = menu.find((entry) => entry._id === activeCategory);
    return category ? category.products.map((product) => ({ ...product, __icon: category.icon })) : [];
  }, [allProducts, menu, activeCategory, search]);

  const minWidth = compact ? 110 : columns >= 5 ? 150 : columns === 4 ? 165 : 180;

  const handleSearchEnter = () => {
    const term = search.trim().toLowerCase();
    if (!term) return;
    const exactMatch =
      allProducts.find((p) => (p.sku || '').trim().toLowerCase() === term) ||
      allProducts.find((p) => p.name.trim().toLowerCase() === term);
    const target = exactMatch || (visible.length === 1 ? visible[0] : null);
    if (target) {
      onAdd(target);
      onChangeSearch('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ padding: '14px 16px 10px' }}>
        <Input
          allowClear
          size={compact ? 'middle' : 'large'}
          prefix={<SearchOutlined />}
          placeholder="Search product name or scan SKU / press Enter…"
          value={search}
          onChange={(event) => onChangeSearch(event.target.value)}
          onPressEnter={handleSearchEnter}
          style={{ width: '100%' }}
        />
      </div>

      {!search && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            overflowX: 'auto',
            padding: '2px 16px 12px',
            scrollbarWidth: 'thin',
            flexShrink: 0,
          }}
        >
          <Tag.CheckableTag
            checked={activeCategory === '__all__'}
            onChange={() => onChangeCategory('__all__')}
            style={{
              height: 32,
              padding: '0 14px',
              marginInlineEnd: 0,
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              background: activeCategory === '__all__' ? '#165DFF' : '#fff',
              borderColor: activeCategory === '__all__' ? '#165DFF' : '#d9d9d9',
              color: activeCategory === '__all__' ? '#fff' : '#475569',
            }}
          >
            All
          </Tag.CheckableTag>
          {menu.map((category) => {
            const active = activeCategory === category._id;
            return (
              <Tag.CheckableTag
                key={category._id}
                checked={active}
                onChange={() => onChangeCategory(category._id)}
                style={{
                  height: 32,
                  padding: '0 12px',
                  marginInlineEnd: 0,
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: active ? '#165DFF' : '#fff',
                  borderColor: active ? '#165DFF' : '#d9d9d9',
                  color: active ? '#fff' : '#475569',
                }}
              >
                {category.icon && category.icon !== '📦' ? <span>{category.icon}</span> : null}
                <span>{category.name}</span>
                <span
                  style={{
                    background: active ? 'rgba(255,255,255,0.22)' : '#f1f5f9',
                    color: active ? '#fff' : '#64748b',
                    borderRadius: 999,
                    padding: '0 7px',
                    fontSize: 11,
                    lineHeight: '18px',
                    fontWeight: 700,
                  }}
                >
                  {category.products.length}
                </span>
              </Tag.CheckableTag>
            );
          })}
        </div>
      )}

      <div style={{ flex: 1, overflow: 'auto', padding: '0 16px 16px' }}>
        {visible.length === 0 ? (
          <Empty description="No products match your search" style={{ marginTop: 80 }} />
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(auto-fill, minmax(${minWidth}px, 1fr))`,
              gap: compact ? 8 : 14,
            }}
          >
            {visible.map((product) => (
              <ProductCard
                key={product._id}
                product={product}
                categoryIcon={(product as { __icon?: string }).__icon}
                currency={currency}
                compact={compact}
                cartQty={cartQtyByProduct[product._id] || 0}
                onAdd={onAdd}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CatalogPane;
