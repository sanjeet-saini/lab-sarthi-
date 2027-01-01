"use client";
import {FeatureFrame,PublicPageFrame} from "./concept-home/chrome";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import "./marketing-refresh.css";
import "./concept-home/kit.css";

export function MarketingFrame({children}:{children:ReactNode}){
  const path = usePathname()?.replace(/\/$/, "");
  if (/^\/(?:marketing\/)?(?:features(?:\/|$)|about$)/.test(path ?? "")) return <FeatureFrame>{children}</FeatureFrame>;
  return path === "" || path === "/marketing" ? children : <PublicPageFrame directory={path === "/faq" || path === "/marketing/faq"}>{children}</PublicPageFrame>;
}
