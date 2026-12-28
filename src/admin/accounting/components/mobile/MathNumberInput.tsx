import React, { useEffect, useState } from "react";

/**
 * Safe recursive-descent math expression evaluator (zero eval / new Function).
 * Supports: numbers (`.` or `,` decimal), +, -, *, /, parentheses (), spaces.
 * Returns null if empty or invalid.
 */
export function evalMathExpr(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .trim()
    .replace(/,/g, ".")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\s+/g, "");
  if (!cleaned) return null;

  let pos = 0;

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < cleaned.length && (cleaned[pos] === "+" || cleaned[pos] === "-")) {
      const op = cleaned[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < cleaned.length && (cleaned[pos] === "*" || cleaned[pos] === "/")) {
      const op = cleaned[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    if (cleaned[pos] === "+") {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === "-") {
      pos++;
      const f = parseFactor();
      return f === null ? null : -f;
    }
    if (cleaned[pos] === "(") {
      pos++;
      const val = parseExpr();
      if (val === null || cleaned[pos] !== ")") return null;
      pos++;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < cleaned.length) {
      const ch = cleaned[pos];
      if (ch >= "0" && ch <= "9") {
        pos++;
      } else if (ch === "." && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start || (pos === start + 1 && cleaned[start] === ".")) return null;
    const num = Number(cleaned.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpr();
  if (result === null || pos !== cleaned.length || !Number.isFinite(result)) return null;
  return Math.round((result + Math.sign(result) * Number.EPSILON) * 100) / 100;
}

export function hasMathOperator(raw: string): boolean {
  const s = String(raw || "").trim();
  // Operator anywhere after the first char (ignore leading negative sign alone)
  return s.length > 1 && /[+\-*/×÷]/.test(s.slice(1));
}

export interface MathNumberInputProps {
  id?: string;
  value: string;
  onChangeText: (next: string) => void;
  onCommitNumber?: (val: number | null) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
  disabled?: boolean;
}

/**
 * Drop-in text input that accepts inline math expressions (e.g. "1200+350", "50*4").
 * Shows a live "= result" preview while typing an expression and resolves it on blur / Enter.
 */
export function MathNumberInput({
  id,
  value,
  onChangeText,
  onCommitNumber,
  placeholder = "0",
  className,
  style,
  ariaLabel,
  disabled,
}: MathNumberInputProps) {
  const [focused, setFocused] = useState(false);

  const preview = hasMathOperator(value) ? evalMathExpr(value) : null;

  const commit = () => {
    setFocused(false);
    const evaluated = evalMathExpr(value);
    if (hasMathOperator(value) && evaluated !== null) {
      const textVal = String(evaluated);
      onChangeText(textVal);
      onCommitNumber?.(evaluated);
      return;
    }
    if (onCommitNumber) {
      onCommitNumber(value.trim() === "" ? null : evaluated);
    }
  };

  useEffect(() => {
    // Keep silent if parent updates value externally
  }, [value]);

  return (
    <div style={{ position: "relative", width: style?.width ?? "100%", flex: style?.flex }}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={ariaLabel}
        placeholder={placeholder}
        disabled={disabled}
        value={value}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          const v = e.target.value;
          onChangeText(v);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && hasMathOperator(value)) {
            e.preventDefault();
            commit();
          }
        }}
        className={className}
        style={style}
      />
      {(focused || preview !== null) && preview !== null && (
        <div
          style={{
            position: "absolute",
            right: 8,
            top: "50%",
            transform: "translateY(-50%)",
            fontSize: 11,
            fontWeight: 800,
            color: "#34d399",
            background: "rgba(15, 23, 42, 0.9)",
            padding: "1px 6px",
            borderRadius: 6,
            pointerEvents: "none",
          }}
        >
          = {preview.toLocaleString("en-US", { maximumFractionDigits: 2 })}
        </div>
      )}
    </div>
  );
}
