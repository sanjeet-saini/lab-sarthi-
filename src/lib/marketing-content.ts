export type Feature = {
  slug: string;
  title: string;
  description: string;
  available: string[];
  roadmap?: string[];
};
export const features: Feature[] = [
  {
    slug: "patient-registration-billing",
    title: "Patient registration & billing",
    description:
      "Give reception a connected starting point for each patient visit.",
    available: [
      "Find returning patients by mobile number and keep their visit history together.",
      "Record age or date of birth, referring doctor and selected tests with the bill.",
      "Apply discounts, record cash, UPI or card payments, and collect outstanding dues.",
      "Print an A4 or thermal receipt and add tests to an eligible existing case.",
    ],
  },
  {
    slug: "sample-collection",
    title: "Sample collection",
    description:
      "Keep pending specimens visible from registration through collection.",
    available: [
      "Work through the collection queue and mark specimens collected with time and collector.",
      "Print accession barcode labels for each sample type.",
      "Whole-case cancellation refunds the report charge only before any sample is collected.",
    ],
  },
  {
    slug: "lab-website-home-collection",
    title: "Lab website & home collection",
    description:
      "Bring collection requests closer to your lab’s daily workflow.",
    available: [
      "Follow specimens through the in-lab collection queue and print accession labels.",
      "A dedicated white-label workspace can use the lab’s name, logo and own domain.",
    ],
    roadmap: [
      "Coming soon — a public website for each laboratory.",
      "Coming soon — online home-collection requests and a booking inbox.",
    ],
  },
  {
    slug: "referral-doctor-commission",
    title: "Referral doctors & commissions",
    description: "Maintain referring-doctor records alongside patient visits.",
    available: [
      "Save doctor names, qualifications, registration details and clinic contacts.",
      "Link a referring doctor when registering a patient case.",
    ],
    roadmap: [
      "Coming soon — referral commission tracking, configurable rates and commission statements.",
    ],
  },
  {
    slug: "lab-workflow-outsourcing",
    title: "Workflow & outsourcing",
    description: "See the next step for each patient case in one work queue.",
    available: [
      "Follow cases through payment, collection, result entry, review, report ready and delivery.",
      "Use routine or urgent priority to organise the day’s work.",
    ],
    roadmap: [
      "Coming soon — partner-lab records and outsourced-test tracking. Outsourced cases use the same report pricing.",
    ],
  },
  {
    slug: "lab-result-entry-review",
    title: "Result entry & review",
    description:
      "Put an accountable review step between result entry and delivery.",
    available: [
      "Enter observed values beside units and age- and gender-appropriate reference ranges.",
      "See high, low and configured critical flags before submitting for review.",
      "Approve reports or return them with a review note.",
      "Approval locks a report snapshot. Subsequent corrections follow the amendment workflow.",
    ],
  },
  {
    slug: "pathology-report-templates",
    title: "Pathology report templates",
    description: "Carry your laboratory’s identity into every approved report.",
    available: [
      "Choose modern, classic or uploaded-letterhead report styling.",
      "Configure headers, footers, signatures, QR codes and print options.",
      "Download or print A4 PDFs and share secure report links.",
      "Preview print settings before saving changes.",
    ],
  },
  {
    slug: "lab-test-catalog",
    title: "Lab test catalogue",
    description:
      "Keep your tests, prices and reporting parameters in one place.",
    available: [
      "Start with editable defaults from the master catalogue or maintain your own tests.",
      "Set sample type, method, turnaround time, price, parameters and units.",
      "Maintain age and gender reference bands with a pathologist’s review.",
      "One case remains one report charge, however many tests are ordered.",
    ],
  },
  {
    slug: "lab-analytics-expenses",
    title: "Lab analytics & expenses",
    description:
      "Start with a clear view of current work and daily collections.",
    available: [
      "See dashboard stage counts, recent cases and work awaiting action.",
      "Review invoice dues and daily collections by payment mode.",
      "Review wallet debits, credits and refunds.",
    ],
    roadmap: [
      "Coming soon — expense recording, profit-and-loss views and expanded management analytics.",
    ],
  },
  {
    slug: "lab-staff-permissions",
    title: "Lab staff & permissions",
    description: "Give each person the access their work requires.",
    available: [
      "Invite staff by email and use owner, reception, technician and pathologist roles.",
      "Configure role permissions within the lab.",
      "Keep patient, billing, result and approval activity traceable in the audit log.",
      "Each laboratory has its own workspace and data boundary.",
    ],
  },
];
export const includedFeatures = [
  "Patient registration and visit history",
  "Billing, receipts and dues",
  "Sample collection and labels",
  "Result entry and reference bands",
  "Pathologist review and amendments",
  "Branded PDF reports",
  "WhatsApp sharing and QR verification",
  "Test catalogue and editable ranges",
  "Staff roles and permissions",
  "Workflow queues and priority",
  "Audit history",
  "Wallet and ledger",
];
export const faqs = [
  {
    question: "What counts as one report?",
    answer:
      "One patient case or invoice counts as one report, regardless of the number of tests it contains. The charge is taken when the case is created and billed.",
  },
  {
    question: "Does every lab receive every feature?",
    answer:
      "Yes. All available features are included for every lab. Roadmap items are labelled Coming soon throughout this website.",
  },
  {
    question: "How do monthly volume slabs work?",
    answer:
      "Pricing starts at ₹1 per report: Starter covers reports 1–500 at ₹1.00, Growth covers 501–2,000 at ₹0.75, and Pro covers 2,001 onwards at ₹0.50. Custom: Talk to us. Each report uses the rate for its position in that calendar month. Earlier reports keep their original charges. The counter resets at midnight on the first day of the month in Asia/Kolkata.",
  },
  {
    question: "Does wallet credit expire?",
    answer:
      "Paid wallet credit never expires. Unused trial credit lapses at the end of the seven-day trial. An 18% GST amount is added to wallet top-ups. The full top-up credit goes into the wallet.",
  },
  {
    question: "When is a report charge refunded?",
    answer:
      "Cancelling the whole case before any sample is collected refunds the stored report charge. Removing some tests leaves one report and gives no refund. Refunds do not reduce the month’s report count.",
  },
  {
    question: "Are zero-value cases charged?",
    answer:
      "A case whose bill total is ₹0 is free. It does not count toward the monthly report volume. Adding tests to an existing case does not create another report charge.",
  },
  {
    question: "Can a lab start using it the same day?",
    answer:
      "A same-day start is possible after account setup, entering test prices, checking reference ranges and configuring the report. Import size and your review requirements affect the time needed.",
  },
  {
    question: "Can patients receive reports by email?",
    answer:
      "Secure links, WhatsApp sharing, QR verification and PDF printing are available. Patient report delivery by email is coming soon. Account invitations and sign-in codes already use email.",
  },
];
export const guidePages = [
  {
    path: "/best-pathology-software-india",
    title: "Choosing pathology software in India",
    description:
      "A practical checklist for evaluating laboratory software, from registration and reports to costs and data handling.",
    sections: [
      [
        "Start with one real patient journey",
        "Ask each vendor to demonstrate registration, billing, sample collection, result entry, pathologist approval and delivery using your own test list. Check how returning patients, outstanding dues and amendments behave. Review the hand-offs your staff will use every day.",
      ],
      [
        "Review report quality with your pathologist",
        "Check units, age and gender reference bands, abnormal flags, signature placement and amended-report handling. Print on your own letterhead and printer. Validate imported reference ranges against your laboratory’s methods and population before using them for patient care.",
      ],
      [
        "Compare the full cost",
        "Ask what the chargeable unit means, when charges happen, what is included, and how refunds work. Estimate a normal month and a busy month. Check GST, onboarding costs and wallet expiry terms. Lab Sarthi charges one case at creation using marginal monthly report slabs, with every available feature included.",
      ],
      [
        "Test permissions and data handling",
        "Ask who can register patients, enter results, approve reports and change settings. Review how access is withdrawn when staff leave, how report links are revoked, and what backup, export and incident processes the provider operates. Request written answers for obligations important to your lab.",
      ],
      [
        "Plan a measured migration",
        "Begin with a sample of your test catalogue and patient records. Confirm field mappings, prices and reference ranges. Reconcile totals and review rejected rows. Agree a cutover date, retain necessary historical access and train staff on cancellation and approval rules.",
      ],
      [
        "Where Lab Sarthi fits",
        "Lab Sarthi connects the daily case workflow, branded reporting, staff permissions and a prepaid wallet. Per-lab websites, referral commissions, partner-lab tracking and expanded expense analytics are coming soon. Use a demo to check the current release against your own requirements.",
      ],
    ],
  },
  {
    path: "/nabl-compliant-lab-software-india",
    title: "Software that supports NABL-style lab practices",
    description:
      "Understand how software can support traceability, review and document practices in an Indian laboratory.",
    sections: [
      [
        "Accreditation belongs to the laboratory",
        "Lab Sarthi supports NABL-style practices through traceable records, controlled roles and review workflows. A laboratory must assess the applicable accreditation criteria, its methods, staff competence and quality-management processes with the relevant accreditation body.",
      ],
      [
        "Trace the patient, specimen and report",
        "Use consistent patient and case identification. Record specimen collection time and collector, preserve the relationship between ordered tests and results, and review who approved the report. Check that your operating procedure covers specimen acceptance, rejection and escalation alongside the software workflow.",
      ],
      [
        "Control reference intervals and report release",
        "Have the responsible pathologist validate units, reference intervals and critical limits for each method and relevant patient population. Limit report approval to authorised staff. Use a documented amendment process so a corrected report has a clear relationship to the earlier release.",
      ],
      [
        "Review evidence during a demo",
        "Follow an example correction, permission change and cancellation in the audit log. Review a printed report for patient identification, test names, results, units, reference information and authorisation. Ask which records can be exported for your internal quality reviews.",
      ],
      [
        "Keep operational responsibilities explicit",
        "Maintain your laboratory’s quality documents, training records, equipment checks, method validation and external quality-assurance arrangements. Confirm backup and restoration arrangements with the provider. Agree retention and access requirements before migration.",
      ],
    ],
  },
];
export const informationPages = [
  {
    path: "/about",
    title: "Built around the working day of a lab",
    description:
      "Tech Guru IT Solutions builds Lab Sarthi for Indian pathology laboratories.",
    sections: [
      [
        "Our work",
        "Tech Guru IT Solutions builds Lab Sarthi to connect reception, sample collection, technical work and pathologist review. We focus on readable reports, accountable hand-offs and pricing that follows case volume.",
      ],
      [
        "Be among the first labs",
        "We are welcoming founding labs that want to help shape the product around real working practices. Book a demo to review the current release and share your requirements.",
      ],
    ],
  },
  {
    path: "/privacy",
    title: "Privacy policy",
    description:
      "How Lab Sarthi handles website enquiries and laboratory workspace information.",
    sections: [
      [
        "Website enquiries",
        "When you contact us, we collect your name, lab name, mobile number, email, city, message and any preferred demo time. Custom pricing enquiries also include branch count, expected report volume and current software. Tech Guru IT Solutions uses these details to respond and follow up. Enquiries are stored for the platform team; notification emails are sent only when a separate notification address is configured.",
      ],
      [
        "Trial accounts",
        "Self signup collects the owner's name, laboratory name, email, Indian mobile and city. We verify email ownership before creating a laboratory account. Trial eligibility records prevent repeat trials for the same email, mobile or lab name and city. Passwords, when chosen, are stored as hashes. Verification and trial reminders are sent to the owner's email.",
      ],
      [
        "Laboratory and patient information",
        "Laboratories use their separate workspaces to process patient records, bills and reports. Access is controlled by account and role. Labs remain responsible for lawful collection, appropriate use and sharing of patient information. A secure report link grants access to its holder and should be shared carefully.",
      ],
      [
        "Access and requests",
        "The service uses essential session cookies for sign-in and security. Contact our support email for questions about access, correction, deletion or retention. Requests involving laboratory patient records should first go to the laboratory that collected them. Applicable legal and accounting retention duties may affect deletion.",
      ],
    ],
  },
  {
    path: "/terms",
    title: "Terms of use",
    description:
      "Service terms for using Lab Sarthi and its prepaid report wallet.",
    sections: [
      [
        "Service provider and access",
        "Lab Sarthi is built by Tech Guru IT Solutions. Keep account details private, invite only authorised staff and use the service lawfully. Each lab is responsible for its clinical decisions, validated methods, reference intervals, report authorisation and patient communications.",
      ],
      [
        "Charges and availability",
        "Charges follow the published platform report slabs or an agreed laboratory override. One case is one report. Paid wallet credit never expires, and 18% GST is extra on top-ups. A case billed at ₹0 is free and excluded from monthly volume. A new paid case requires sufficient balance. Available features are included for every lab. Items marked Coming soon describe planned work.",
      ],
      [
        "Seven-day free trial",
        "A verified self signup creates a seven-day trial with the configured starting credit and all available features. One trial is allowed per email, mobile and lab name with city. Unused trial credit lapses at the trial deadline, including after paid conversion. Without a paid top-up, new case creation stops at expiry. Staff can still view or download existing reports, and patient report links continue to work. The first paid top-up activates the account immediately.",
      ],
      [
        "Service arrangements",
        "Onboarding, imports, support and any additional commercial commitments should be agreed with our team. Contact support for service or account issues. The software supports laboratory operations. Clinical decisions require professional review, and accreditation requires the laboratory to satisfy the applicable criteria.",
      ],
    ],
  },
  {
    path: "/refund-policy",
    title: "Refund policy",
    description:
      "Understand case-charge refunds, wallet credit and top-up enquiries.",
    sections: [
      [
        "Cancelling a case",
        "Cancel the whole case before any sample has been collected to refund the original stored report charge into the lab wallet. Partial test cancellation gives no refund because the case still contains one report. After sample collection the report charge is retained. Cancelling or refunding a case does not lower the monthly volume counter.",
      ],
      [
        "Free cases and existing bills",
        "A ₹0 case has no report charge to refund. Adding tests to an existing case does not create a second report charge. Historical ledger entries preserve their original amounts.",
      ],
      [
        "Top-up questions",
        "Paid wallet credit never expires. Unused trial credit lapses at the end of the seven-day trial. For a mistaken or disputed top-up, contact our team with the payment reference and laboratory details. The team reviews the payment record and applicable accounting requirements before confirming any resolution.",
      ],
    ],
  },
  {
    path: "/security",
    title: "Security and responsible access",
    description:
      "Lab Sarthi’s workspace separation, access controls and report-sharing practices.",
    sections: [
      [
        "Separate laboratory workspaces",
        "Lab records are scoped to a laboratory, with database row-level access controls supporting that boundary. Staff permissions control available actions. Changes to patient, billing, result and report activity are recorded in audit history.",
      ],
      [
        "Sign-in and report access",
        "The service supports email sign-in codes, password sign-in and configured single sign-on providers. Report links use unguessable tokens and can be revoked by authorised lab staff. Treat a report link as sensitive because its holder can access the associated report.",
      ],
      [
        "Approval and corrections",
        "Approval preserves a report snapshot with the approving pathologist. Corrections follow a versioned amendment process. Laboratory staff should keep devices secure, review access when roles change and follow their own patient-data handling procedures.",
      ],
      [
        "Report a concern",
        "Contact our support email with a description of the issue and steps to reproduce it. Avoid including patient results, passwords or sensitive credentials in an initial report.",
      ],
    ],
  },
];
export const publicPaths = [
  "/",
  "/pricing",
  "/pricing/custom",
  "/features",
  ...features.map((f) => "/features/" + f.slug),
  "/report-formats",
  "/resources",
  ...guidePages.map((p) => p.path),
  "/locations",
  "/faq",
  ...informationPages.map((p) => p.path),
  "/contact",
  "/demo",
];
