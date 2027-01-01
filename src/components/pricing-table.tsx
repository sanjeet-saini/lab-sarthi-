import type { PricingSlab } from "@/lib/pricing";
import { formatINR } from "@/lib/money";

export function SlabTable({ slabs,reports }: { slabs: PricingSlab[]; reports?:number }) {
  return (
    <div className="slab-table">
      <table>
        <caption>Marginal monthly volume slabs</caption>
        <thead>
          <tr>
            <th scope="col">Reports this month</th>
            <th scope="col">Per report</th>
          </tr>
        </thead>
        <tbody>
          {slabs.map((slab) => (
            <tr key={slab.from} className={reports && reports>=slab.from && reports<=(slab.to??Infinity)?"slab-current":undefined}>
              <td>
                <strong>{slab.name ?? "Custom"}</strong>
                <br />
                {slab.from.toLocaleString("en-IN")}
                {slab.to === null
                  ? "+"
                  : ` – ${slab.to.toLocaleString("en-IN")}`}
              </td>
              <td>{formatINR(BigInt(slab.ratePaise))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
