import type { Product } from '../data/products';
import { convertFromUsd, type CurrencyCode, type CurrencyRates } from '../utils/currency';

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildMetaCatalogCsv(
  products: Product[],
  originUrl: string,
  currency: CurrencyCode,
  rates: CurrencyRates,
): string {
  const baseOrigin = originUrl.replace(/\/+$/, '');
  const headers = [
    'id',
    'title',
    'description',
    'availability',
    'condition',
    'price',
    'link',
    'image_link',
    'brand',
    'google_product_category',
  ];

  const rows = products.map((product) => {
    const convertedPrice = convertFromUsd(product.price, currency, rates);
    const priceField = `${convertedPrice} ${currency}`;
    const availability = product.availability === 'In Stock' ? 'in stock' : 'available for order';
    const imageLink = product.image
      ? product.image.startsWith('http')
        ? product.image
        : `${baseOrigin}${product.image}`
      : `${baseOrigin}/`;

    return [
      product.sku,
      product.name,
      product.description,
      availability,
      'new',
      priceField,
      `${baseOrigin}/?product=${encodeURIComponent(product.id)}`,
      imageLink,
      'H.I.A Shopbd.com',
      product.category,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function downloadMetaCatalogCsv(
  products: Product[],
  originUrl: string,
  currency: CurrencyCode,
  rates: CurrencyRates,
) {
  const csv = buildMetaCatalogCsv(products, originUrl, currency, rates);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `hia-shopbd-meta-catalog-${currency.toLowerCase()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
