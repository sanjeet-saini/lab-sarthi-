import {tenantBrand} from "./tenant-brand";
import type {Metadata,Viewport} from "next";
export const metadata:Metadata={manifest:tenantBrand.name ? "/tenant-manifest" : "/manifest.webmanifest",appleWebApp:{capable:true,title:tenantBrand.name || "Lab Sarthi",statusBarStyle:"black-translucent",startupImage:tenantBrand.name ? [] : [
 {url:"/mobile-icons/launch-1170.png",media:"(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"},
 {url:"/mobile-icons/launch-750.png",media:"(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"}
]},icons:{apple:tenantBrand.logo || "/mobile-icons/apple-touch-icon.png"}};
export const viewport:Viewport={width:"device-width",initialScale:1,themeColor:"#075e59"};
