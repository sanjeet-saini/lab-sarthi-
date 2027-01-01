export type FeatureGuide = {
  team: string;
  task: string;
  steps: string[];
  document: string;
  example: [string,string][];
  limitation: string;
  next: string;
};

export const featureGuides: Record<string,FeatureGuide> = {
  "patient-registration-billing": {
    team:"Reception", task:"Register a returning patient for two tests on one visit.",
    steps:["Search by mobile number and confirm the patient’s details before selecting the existing record.","Choose the tests and referring doctor. Review prices and discounts, then enter the payment mode and amount received.","Print the receipt. Any outstanding balance stays against the invoice for later collection."],
    document:"Visit receipt",example:[["Visit","LS-0241"],["Ordered tests","CBC and fasting glucose"],["Payment mode","UPI"]],
    limitation:"Patient billing and the lab’s software wallet are separate. Two tests billed on the same case still use one report charge.",next:"sample-collection"
  },
  "sample-collection": {
    team:"Collection",task:"Match a specimen tube to its order before it leaves the collection desk.",
    steps:["Open the collection queue and find the pending specimens for the visit.","Print an accession label for each required specimen type and match the label to the tube.","Record collection. The collector and collection time stay with the sample for the next team."],
    document:"Specimen label",example:[["Accession","DEMO-0241"],["Specimen","EDTA whole blood"],["Queue status","Collected"]],
    limitation:"The whole-case cancellation refund is available only before any sample has been collected.",next:"lab-result-entry-review"
  },
  "lab-website-home-collection":{
    team:"Lab owner",task:"Give staff a lab-branded workspace and follow the specimens received in the lab.",
    steps:["Use the dedicated workspace configured for the laboratory’s identity and domain.","Staff sign in and find registered orders in the in-lab collection queue.","Print the accession label and record the specimen collection against its order."],
    document:"Workspace identity",example:[["Workspace","Example Path Lab"],["Access","Invited staff"],["Collection route","In-lab queue"]],
    limitation:"A dedicated staff workspace is available. A patient-facing lab website and a home-collection booking inbox are planned capabilities.",next:"sample-collection"
  },
  "referral-doctor-commission":{
    team:"Reception",task:"Keep the referring doctor linked to the right visit.",
    steps:["Maintain the doctor’s name, qualification, registration details and clinic contact in Doctors.","Search the referring-doctor field during registration. Add a new doctor if the record is missing.","Select the doctor before saving the visit so the case retains the referral."],
    document:"Referral entry",example:[["Visit","LS-0241"],["Referrer","Dr Example"],["Record type","Patient referral"]],
    limitation:"Recording a referral does not create a commission payment. Rates, statements and commission tracking are on the roadmap.",next:"patient-registration-billing"
  },
  "lab-workflow-outsourcing":{
    team:"Operations",task:"Find the next action for a case waiting at the bench.",
    steps:["Open the workflow queue to see cases by their current stage.","Use the routine or urgent priority to decide which case to handle next.","Follow the case through collection, result entry, review and delivery as staff complete each action."],
    document:"Work queue entry",example:[["Case","LS-0241"],["Priority","Routine"],["Current stage","Pathologist review"]],
    limitation:"The current queue tracks work inside the lab. Partner-lab records and tracking of outsourced tests are planned.",next:"lab-result-entry-review"
  },
  "lab-result-entry-review":{
    team:"Bench and review",task:"Move a measured result from the technician’s worksheet to an approved report.",
    steps:["Enter the observed value beside its unit and applicable reference interval. Check any high, low or critical flag.","Submit results for review. All specimens must be collected before approval. When single-person approval is disabled, another authorised user must approve.","The reviewer approves or returns the case with a note. Approval freezes the report snapshot; later corrections follow the amendment workflow."],
    document:"Result worksheet",example:[["Parameter","Haemoglobin"],["Illustrative result","14.5 g/dL"],["Handoff","Technician → Pathologist"]],
    limitation:"A result flag identifies a value for review. Clinical interpretation remains with the authorised reviewer.",next:"pathology-report-templates"
  },
  "pathology-report-templates":{
    team:"Reporting",task:"Prepare an A4 patient report on your laboratory’s letterhead.",
    steps:["Choose the report style or uploaded letterhead. Configure lab identity, signatures, footer and verification options.","Preview the print layout and check long test names, units and reference intervals before saving.","After approval, print or download the A4 PDF, or share the secure report link. A configured QR code lets the recipient verify the report."],
    document:"Report proof",example:[["Report","Complete blood count"],["Output","A4 PDF"],["Identity","Lab letterhead and signatory"]],
    limitation:"Manual link sharing and configured automatic WhatsApp delivery are separate options. Patient report email is coming soon.",next:"lab-result-entry-review"
  },
  "lab-test-catalog":{
    team:"Lab owner",task:"Define a test once so reception and the bench use the same test record.",
    steps:["Start with an editable master test or maintain a lab-specific test.","Set the specimen, method, turnaround time and price. Add the reporting parameters and their units.","Have the responsible reviewer check the age and gender reference bands before staff use the test for reporting."],
    document:"Catalogue entry",example:[["Test","Complete blood count"],["Specimen","EDTA whole blood"],["Parameter","Haemoglobin · g/dL"]],
    limitation:"Catalogue defaults can be edited. A laboratory must validate its reference intervals for its own methods and patient population.",next:"patient-registration-billing"
  },
  "lab-analytics-expenses":{
    team:"Lab owner",task:"Reconcile the day’s patient collections and review software wallet usage.",
    steps:["Use the dashboard to see recent cases, stage counts and work awaiting action.","Review patient receipts by payment mode and check outstanding invoice dues.","Open the wallet ledger to inspect software credits, case debits and eligible refunds separately."],
    document:"Daily collections",example:[["Receipt mode","UPI"],["Patient account","Invoice and dues"],["Software account","Lab wallet"]],
    limitation:"Collections and wallet entries are available today. Expense recording, profit-and-loss views and expanded analytics are planned.",next:"patient-registration-billing"
  },
  "lab-staff-permissions":{
    team:"Lab owner",task:"Give a technician the access needed for bench work.",
    steps:["Invite the staff member by email from the lab’s staff settings.","Choose a role and review permissions for patient records, collection, result entry, approval and settings.","Use the activity history to trace recorded actions inside this laboratory’s workspace."],
    document:"Staff invitation",example:[["Role","Technician"],["Work area","Result entry"],["Access scope","Assigned laboratory"]],
    limitation:"Result entry and approval are separate permissions. Access depends on the role and the lab’s configured permissions.",next:"lab-result-entry-review"
  }
};
