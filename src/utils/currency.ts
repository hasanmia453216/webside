export type CurrencyCode = 'USD' | 'BDT' | 'EUR';

export interface CurrencyRates {
  USD: number;
  BDT: number;
  EUR: number;
}

export const DEFAULT_CURRENCY_RATES: CurrencyRates = {
  USD: 1,
  BDT: 120,
  EUR: 0.92,
};

export interface CurrencyConfig {
  code: CurrencyCode;
  label: string;
  symbol: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  USD: { code: 'USD', label: 'USD ($)', symbol: '$' },
  BDT: { code: 'BDT', label: 'BDT (৳)', symbol: '৳' },
  EUR: { code: 'EUR', label: 'EUR (€)', symbol: '€' },
};

export function convertFromUsd(
  usdAmount: number,
  currency: CurrencyCode,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): number {
  const rate = rates[currency] ?? 1;
  return Math.round(usdAmount * rate);
}

export function convertToUsd(
  displayAmount: number,
  currency: CurrencyCode,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): number {
  const rate = rates[currency] ?? 1;
  if (rate <= 0) return displayAmount;
  return Math.round(displayAmount / rate);
}

export function formatPrice(
  usdAmount: number,
  currency: CurrencyCode,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): string {
  const config = CURRENCIES[currency] ?? CURRENCIES.USD;
  const converted = convertFromUsd(usdAmount, currency, rates);
  return `${config.symbol}${converted.toLocaleString('en-US')}`;
}
