import { tenantBrand } from "@/lib/tenant-brand";

export default function TenantOffline() {
  return <main style={{maxWidth:"30rem",margin:"15vh auto",padding:"2rem"}}>
    {tenantBrand.logo && <img src={tenantBrand.logo} alt="" width={64} height={64}/>}
    <p>{tenantBrand.name}</p><h1>You are offline</h1>
    <p>Reconnect to continue.</p><a href="/">Try again</a>
  </main>;
}
