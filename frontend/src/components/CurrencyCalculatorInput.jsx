import { Calculator } from 'lucide-react';
import {
  evaluateMathExpression,
  formatResolvedNumber,
  isMathExpression,
} from '../lib/calculator';
import { formatCurrency } from '../lib/constants';

export default function CurrencyCalculatorInput({
  id,
  name,
  value,
  onChange,
  placeholder = '0,00',
  className = '',
  autoFocus = false,
  disabled = false,
}) {
  const showExpr = isMathExpression(value);
  const evaluated = showExpr ? evaluateMathExpression(value) : null;

  function resolveValue() {
    if (!showExpr || evaluated === null) return false;
    onChange(formatResolvedNumber(evaluated));
    return true;
  }

  function handleKeyDown(e) {
    if (e.key === '=') {
      if (showExpr && evaluated !== null) {
        e.preventDefault();
        resolveValue();
      } else {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'Enter' && showExpr) {
      e.preventDefault();
      resolveValue();
    }
  }

  function handleBlur() {
    if (showExpr && evaluated !== null) {
      resolveValue();
    }
  }

  return (
    <div className="space-y-1">
      <div className="relative">
        <input
          id={id}
          name={name}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          placeholder={placeholder}
          autoFocus={autoFocus}
          disabled={disabled}
          className={`pr-9 ${className}`}
        />
        <span
          className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 ${
            showExpr
              ? evaluated !== null
                ? 'text-indigo-500'
                : 'text-amber-500'
              : 'text-slate-400'
          }`}
          title="Aceita contas inline (+ - * / e parênteses). Pressione Enter, = ou saia do campo para calcular."
        >
          <Calculator className="h-4 w-4" />
        </span>
      </div>

      {showExpr && (
        <div className="flex items-center justify-between px-1 text-[11px]">
          {evaluated !== null ? (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                resolveValue();
              }}
              className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              title="Clique para aplicar o resultado"
            >
              = {formatCurrency(evaluated)}
            </button>
          ) : (
            <span className="text-amber-600 dark:text-amber-400">
              Expressão incompleta...
            </span>
          )}
          <span className="text-[10px] text-slate-400">Enter ou = para aplicar</span>
        </div>
      )}
    </div>
  );
}
