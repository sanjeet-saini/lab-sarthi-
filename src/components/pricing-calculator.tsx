"use client";
import {SlabTable} from "./pricing-table";
import {RollingText} from "./kit-parts";
import { useState } from "react";
import { monthlyCostPaise, type PricingSlab } from "@/lib/pricing";
import { formatINR } from "@/lib/money";

export function PricingCalculator({ slabs }: { slabs: PricingSlab[] }) {
  const [value, setValue] = useState("1200");
  const reports = Number(value);
  const valid = value !== "" && Number.isSafeInteger(reports) && reports >= 0;
  const total = valid ? monthlyCostPaise(reports, slabs) : 0n;
  const average = reports > 0 ? Number(total) / reports / 100 : 0;
  return (
    <><SlabTable slabs={slabs} reports={valid?reports:0}/>
    <section
      className="site-calculator panel"
      aria-label="Monthly cost calculator"
    >
      <h2>What would your month cost?</h2>
      <label htmlFor="monthly-reports">Reports per month</label>
      <p>One patient case counts as one report, however many tests it contains.</p>
      <div className="volume-controls">
      <input
        id="monthly-reports"
        inputMode="numeric"
        type="number"
        min="0"
        max={Number.MAX_SAFE_INTEGER}
        step="1"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-describedby="calculator-help"
      />
      <input
        className="pricing-volume-slider"
        type="range"
        aria-label="Reports per month slider"
        aria-describedby="calculator-help"
        min={0}
        max={Math.max(5000, valid ? reports : 0)}
        step={1}
        value={valid ? reports : 0}
        onChange={(event) => setValue(event.target.value)}
      />
      </div>
      <p id="calculator-help">
        Estimate assumes all cases have a bill total above ₹0 and the published
        default slabs apply.
      </p>
      {valid ? (
        <div aria-live="polite" className="site-cost">
          <div>
            <span>Monthly report charges</span>
            <output data-testid="monthly-total"><RollingText value={formatINR(total)}/></output>
          </div>
          <div>
            <small className="slab-math">{slabs.map(s=>({count:Math.max(0,Math.min(reports,s.to??reports)-s.from+1),rate:s.ratePaise})).filter(s=>s.count>0).map((s,i)=><span key={i}>{i>0 && " + "}{s.count.toLocaleString("en-IN")+" × "+formatINR(BigInt(s.rate))}</span>)}{reports===0 && "0"} = {formatINR(total).replace(/\.00$/,"")}</small>
            <span>Average per report</span>
            <output data-testid="average-rate"><RollingText value={"₹" + average.toFixed(2)}/></output>
          </div>
        </div>
      ) : (
        <p role="alert">
          Enter a whole, non-negative report count within the supported numeric
          range.
        </p>
      )}
      <p>
        18% GST applies on wallet top-ups. Credit equal to your top-up amount
        enters your wallet.
      </p>
    </section></>
  );
}

