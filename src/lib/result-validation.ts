export type ResultRule = {
  kind: string;
  decimals: number;
  allowQualifiers: boolean;
  possibleMin: string | null;
  possibleMax: string | null;
  options: string[];
};

export function acceptsResult(value: string, rule: ResultRule, editing = false): boolean {
  if (!value) return editing;
  if (value.length > 5000) return false;
  if (rule.kind === "options") return editing || rule.options.includes(value);
  if (rule.kind === "text") return /^[\p{L}\p{M} .,;:'()\-/]+$/u.test(value) && (editing || /\p{L}/u.test(value));
  if (rule.kind === "mixed") return /^[\p{L}\p{M}\p{N} .,;:'()+%<>\-/]+$/u.test(value) && (editing || /[\p{L}\p{N}]/u.test(value));
  const digits = rule.allowQualifiers ? value.replace(/^[<>]/, "") : value;
  if (!/^\d*(?:\.\d*)?$/.test(digits)) return false;
  const fraction = digits.split(".")[1];
  if (fraction !== undefined && (!rule.decimals || fraction.length > rule.decimals)) return false;
  return editing || (/\d/.test(digits) && !digits.endsWith(".") && Number.isFinite(Number(digits)));
}

/** A high-but-allowed ALT reading gets a spelling/units recheck, separate from an override. */
export function altRecheck(code:string,name:string,unit:string,value:string,rule:ResultRule):boolean {
  return code==="LFT" && name==="ALT" && unit==="U/L" && Number(rule.possibleMax)===10000 &&
    acceptsResult(value,rule) && !/^[<>]/.test(value) && Number(value)>=9000 && Number(value)<=10000;
}

export function implausible(value: string, rule: ResultRule): boolean {
  if (rule.kind !== "numeric" || !acceptsResult(value, rule)) return false;
  const n = Number(value.replace(/^[<>]/, ""));
  const below = rule.possibleMin !== null && (value.startsWith("<") ? n <= Number(rule.possibleMin) : n < Number(rule.possibleMin));
  const above = rule.possibleMax !== null && (value.startsWith(">") ? n >= Number(rule.possibleMax) : n > Number(rule.possibleMax));
  return (!value.startsWith(">") && below) || (!value.startsWith("<") && above);
}
