import { useState } from 'react';
import { Package } from 'lucide-react';
import type { Product } from '../data/products';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export function ProductVisual({ product, className = '' }: ProductVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (product.image && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#EFECE6] ${className}`}>
        <img
          src={product.image}
          alt={`${product.name} — ${product.material}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  // Bespoke studio architectural vector visuals for secondary catalog slots or image load fallback
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#F4F1EA] via-[#EAE5DA] to-[#DFD9CC] ${className}`}
      role="img"
      aria-label={`${product.name} architectural studio illustration`}
    >
      {product.svgKind === 'clock' && (
        <svg viewBox="0 0 320 240" className="h-full w-full p-8 transition-transform duration-300 ease-out group-hover:scale-[1.03]">
          <defs>
            <linearGradient id="clockBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FAFAF8" />
              <stop offset="100%" stopColor="#E4DFD4" />
            </linearGradient>
          </defs>
          <ellipse cx="160" cy="208" rx="68" ry="10" fill="#18181B" fillOpacity="0.08" />
          <circle cx="160" cy="116" r="78" fill="#27272A" />
          <circle cx="160" cy="116" r="71" fill="url(#clockBody)" />
          <circle cx="160" cy="116" r="64" fill="none" stroke="#D4CEC2" strokeWidth="1" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <line
              key={deg}
              x1="160"
              y1="56"
              x2="160"
              y2={deg % 90 === 0 ? '66' : '61'}
              stroke="#18181B"
              strokeWidth={deg % 90 === 0 ? '2' : '1'}
              transform={`rotate(${deg} 160 116)`}
            />
          ))}
          <line x1="160" y1="116" x2="160" y2="78" stroke="#18181B" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="160" y1="116" x2="195" y2="128" stroke="#18181B" strokeWidth="2" strokeLinecap="round" />
          <line x1="160" y1="126" x2="132" y2="90" stroke="#1A3C34" strokeWidth="1.25" strokeLinecap="round" />
          <circle cx="160" cy="116" r="4" fill="#B69B5C" />
        </svg>
      )}

      {product.svgKind === 'carafe' && (
        <svg viewBox="0 0 320 240" className="h-full w-full p-8 transition-transform duration-300 ease-out group-hover:scale-[1.03]">
          <ellipse cx="160" cy="204" rx="76" ry="10" fill="#18181B" fillOpacity="0.08" />
          <path
            d="M124 94 C124 84, 134 78, 136 66 L184 66 C186 78, 196 84, 196 94 L204 176 C204 190, 190 198, 160 198 C130 198, 116 190, 116 176 Z"
            fill="#8E7559"
            fillOpacity="0.28"
            stroke="#5C4936"
            strokeWidth="1.5"
          />
          <path
            d="M122 142 C142 138, 178 146, 198 140 L201 174 C201 186, 186 194, 160 194 C134 194, 119 186, 119 174 Z"
            fill="#B69B5C"
            fillOpacity="0.24"
          />
          <path
            d="M136 42 L184 42 L179 74 C178 80, 172 84, 160 84 C148 84, 142 80, 141 74 Z"
            fill="#FFFFFF"
            fillOpacity="0.45"
            stroke="#5C4936"
            strokeWidth="1.5"
          />
          <line x1="138" y1="42" x2="182" y2="42" stroke="#5C4936" strokeWidth="2" />
        </svg>
      )}

      {product.svgKind === 'tray' && (
        <svg viewBox="0 0 320 240" className="h-full w-full p-8 transition-transform duration-300 ease-out group-hover:scale-[1.03]">
          <ellipse cx="160" cy="176" rx="108" ry="18" fill="#18181B" fillOpacity="0.09" />
          <path
            d="M58 134 C58 118, 80 108, 160 108 C240 108, 262 118, 262 134 L256 156 C256 172, 232 182, 160 182 C88 182, 64 172, 64 156 Z"
            fill="#CFC7B8"
            stroke="#A39988"
            strokeWidth="1.5"
          />
          <ellipse cx="160" cy="132" rx="98" ry="22" fill="#E6DFD3" stroke="#BDB4A4" strokeWidth="1.2" />
          <ellipse cx="160" cy="133" rx="76" ry="14" fill="#D9D1C2" stroke="#BDB4A4" strokeWidth="1" />
          <circle cx="132" cy="126" r="14" fill="#B69B5C" fillOpacity="0.85" />
          <circle cx="132" cy="126" r="9" fill="#FAFAF8" fillOpacity="0.55" />
          <rect x="168" y="122" width="38" height="10" rx="5" fill="#27272A" />
        </svg>
      )}

      {!product.svgKind && (
        <div className="flex flex-col items-center gap-2 text-[#71717A]">
          <Package className="h-8 w-8 stroke-[1.5]" />
          <span className="text-xs font-medium">{product.name}</span>
        </div>
      )}
    </div>
  );
}
