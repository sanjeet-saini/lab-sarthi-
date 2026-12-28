-- Apply the owner's default once across existing labs. Keep their previous
-- selection available in Settings; replaying this migration respects subsequent choices.
SELECT set_config('app.platform','on',true);
DO $$ BEGIN
  IF to_regclass('classic_patient_number') IS NULL THEN
    UPDATE lab_settings SET print = print
      || CASE WHEN print->>'template' IN ('modern','classic','letterhead') THEN
        jsonb_build_object('previousTemplate', CASE WHEN print->>'template'='classic'
          THEN 'classic-legacy' ELSE print->>'template' END)
        ELSE '{}'::jsonb END
      || '{"template":"classic"}'::jsonb;
  END IF;
END $$;
ALTER TABLE lab_settings ALTER COLUMN print SET DEFAULT '{"template":"classic"}'::jsonb;
CREATE SEQUENCE IF NOT EXISTS classic_patient_number MAXVALUE 99999999;
CREATE SEQUENCE IF NOT EXISTS classic_visit_number;
GRANT USAGE ON SEQUENCE classic_patient_number, classic_visit_number TO app_user;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS patient_number integer NOT NULL DEFAULT nextval('classic_patient_number');
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS visit_number integer NOT NULL DEFAULT nextval('classic_visit_number');
CREATE UNIQUE INDEX IF NOT EXISTS patients_number_unique ON patients(patient_number);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_visit_unique ON invoices(visit_number);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS panel_name text, ADD COLUMN IF NOT EXISTS referring_centre text;
ALTER TABLE samples ADD COLUMN IF NOT EXISTS received_at timestamptz;
ALTER TABLE signatories ADD COLUMN IF NOT EXISTS designation text, ADD COLUMN IF NOT EXISTS registration text;
ALTER TABLE tests ADD COLUMN IF NOT EXISTS notes text, ADD COLUMN IF NOT EXISTS reference_source text;
ALTER TABLE test_parameters ADD COLUMN IF NOT EXISTS method text, ADD COLUMN IF NOT EXISTS report_range text;

-- Supply editable defaults only for recognisable catalogue rows without overrides.
SELECT set_config('app.platform','on',true);
UPDATE tests t SET notes = v.notes FROM (VALUES
('CBC', 'Complete blood count with differential', 'Red cells carry oxygen, white cells help fight infection and platelets help blood clot. Read the counts together with the patient’s age and symptoms.'),
('ESR', 'Erythrocyte sedimentation rate', 'Measures a marker that can change with inflammation. Read these findings alongside your symptoms and clinical history.'),
('BLOOD_GROUP', 'Blood group and Rh typing', 'Identifies your blood group and Rh type. Read these findings alongside your symptoms and clinical history.'),
('GLU_F', 'Glucose — fasting', 'Measures the amount of sugar in your blood. Read these findings alongside your symptoms and clinical history.'),
('GLU_PP', 'Glucose — postprandial', 'Measures the amount of sugar in your blood. Read these findings alongside your symptoms and clinical history.'),
('GLU_R', 'Glucose — random', 'Measures the amount of sugar in your blood. Read these findings alongside your symptoms and clinical history.'),
('HBA1C', 'Glycated haemoglobin (HbA1c)', 'Reflects average blood sugar over the past few months. Read these findings alongside your symptoms and clinical history.'),
('LFT', 'Liver function test', 'Bilirubin, liver enzymes and proteins give different information about the liver. A single value does not establish the cause of a change.'),
('KFT', 'Kidney / renal function test', 'Kidney markers help assess how the body clears waste. Hydration, diet and medicines can affect these values.'),
('LIPID', 'Lipid profile', 'Cholesterol and triglycerides are blood fats. Your clinician considers these values alongside your age, blood pressure and other risk factors.'),
('THYROID', 'Thyroid profile (T3, T4, TSH)', 'TSH helps regulate thyroid hormone production. Total hormone levels can be affected by pregnancy, medicines and binding proteins.
Finding | Clinical follow-up
Raised TSH | Interpret with free T4.
Low TSH | Interpret with free T4 and, when appropriate, T3.'),
('URINE', 'Urine routine examination', 'Checks the appearance and contents of urine. Read these findings alongside your symptoms and clinical history.'),
('STOOL', 'Stool routine examination', 'Examines a stool sample. Read these findings alongside your symptoms and clinical history.'),
('WIDAL', 'Widal agglutination titres', 'Measures antibodies in the blood. Read these findings alongside your symptoms and clinical history.'),
('HBSAG', 'Hepatitis B surface antigen', 'Checks for a surface protein of the hepatitis B virus. Read these findings alongside your symptoms and clinical history.'),
('MALARIA', 'Malaria parasite examination', 'Looks for malaria parasites in blood. Read these findings alongside your symptoms and clinical history.'),
('DENGUE_NS1', 'Dengue NS1 antigen', 'Looks for a protein from the dengue virus. Read these findings alongside your symptoms and clinical history.'),
('DENGUE_IGG', 'Dengue IgG antibody', 'Checks for antibodies related to dengue. Read these findings alongside your symptoms and clinical history.'),
('DENGUE_IGM', 'Dengue IgM antibody', 'Checks for antibodies related to dengue. Read these findings alongside your symptoms and clinical history.'),
('CRP', 'C-reactive protein', 'Measures a marker that can change with inflammation. Read these findings alongside your symptoms and clinical history.'),
('RA', 'Rheumatoid factor', 'Measures rheumatoid factor, an antibody. Read these findings alongside your symptoms and clinical history.'),
('ASO', 'Antistreptolysin O', 'Measures antibodies made in response to certain bacteria. Read these findings alongside your symptoms and clinical history.'),
('URIC_ACID', 'Uric acid', 'Measures uric acid in the blood. Read these findings alongside your symptoms and clinical history.'),
('CALCIUM', 'Calcium — total', 'Checks minerals or salts in the blood. Read these findings alongside your symptoms and clinical history.'),
('ELECTROLYTES', 'Electrolytes', 'Checks minerals or salts in the blood. Read these findings alongside your symptoms and clinical history.'),
('VIT_D', 'Vitamin D (25-hydroxy)', 'Measures a vitamin level in your blood. Read these findings alongside your symptoms and clinical history.'),
('VIT_B12', 'Vitamin B12', 'Measures a vitamin level in your blood. Read these findings alongside your symptoms and clinical history.'),
('SEMEN', 'Semen analysis', 'Examines semen and sperm cells. Read these findings alongside your symptoms and clinical history.')
) AS v(code,name,notes) WHERE t.code=v.code AND t.name=v.name AND t.notes IS NULL;
UPDATE test_parameters p SET method = v.method FROM tests t, (VALUES
('CBC', 'Complete blood count with differential', 'Hb', 'g/dL', 'Photometry'),
('CBC', 'Complete blood count with differential', 'RBC count', 'million/µL', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Haematocrit', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'MCV', 'fL', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'MCH', 'pg', 'Calculated'),
('CBC', 'Complete blood count with differential', 'MCHC', 'g/dL', 'Calculated'),
('CBC', 'Complete blood count with differential', 'WBC count', '/µL', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Neutrophils', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Lymphocytes', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Monocytes', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Eosinophils', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Basophils', '%', 'Automated cell count'),
('CBC', 'Complete blood count with differential', 'Platelet count', '/µL', 'Automated cell count'),
('ESR', 'Erythrocyte sedimentation rate', 'ESR', 'mm/hour', 'Westergren'),
('BLOOD_GROUP', 'Blood group and Rh typing', 'ABO group', '', 'Agglutination'),
('BLOOD_GROUP', 'Blood group and Rh typing', 'Rh D', '', 'Agglutination'),
('GLU_F', 'Glucose — fasting', 'Fasting glucose', 'mg/dL', 'Hexokinase'),
('GLU_PP', 'Glucose — postprandial', 'Postprandial glucose', 'mg/dL', 'Hexokinase'),
('GLU_R', 'Glucose — random', 'Random glucose', 'mg/dL', 'Hexokinase'),
('HBA1C', 'Glycated haemoglobin (HbA1c)', 'HbA1c', '%', 'HPLC'),
('LFT', 'Liver function test', 'Bilirubin total', 'mg/dL', 'Diazo'),
('LFT', 'Liver function test', 'Bilirubin direct', 'mg/dL', 'Diazo'),
('LFT', 'Liver function test', 'ALT', 'U/L', 'IFCC'),
('LFT', 'Liver function test', 'AST', 'U/L', 'IFCC'),
('LFT', 'Liver function test', 'Alkaline phosphatase', 'U/L', 'Kinetic photometry'),
('LFT', 'Liver function test', 'Total protein', 'g/dL', 'Biuret'),
('LFT', 'Liver function test', 'Albumin', 'g/dL', 'Dye binding'),
('LFT', 'Liver function test', 'Globulin', 'g/dL', 'Calculated'),
('KFT', 'Kidney / renal function test', 'Blood urea nitrogen', 'mg/dL', 'Urease'),
('KFT', 'Kidney / renal function test', 'Creatinine', 'mg/dL', 'Enzymatic'),
('KFT', 'Kidney / renal function test', 'Uric acid', 'mg/dL', 'Uricase'),
('LIPID', 'Lipid profile', 'Total cholesterol', 'mg/dL', 'Enzymatic colorimetric'),
('LIPID', 'Lipid profile', 'Triglycerides', 'mg/dL', 'Enzymatic colorimetric'),
('LIPID', 'Lipid profile', 'HDL cholesterol', 'mg/dL', 'Enzymatic colorimetric'),
('LIPID', 'Lipid profile', 'LDL cholesterol', 'mg/dL', 'Enzymatic colorimetric'),
('THYROID', 'Thyroid profile (T3, T4, TSH)', 'Total T3', 'ng/dL', 'Chemiluminescence immunoassay'),
('THYROID', 'Thyroid profile (T3, T4, TSH)', 'Total T4', 'µg/dL', 'Chemiluminescence immunoassay'),
('THYROID', 'Thyroid profile (T3, T4, TSH)', 'TSH', 'µIU/mL', 'Chemiluminescence immunoassay'),
('URINE', 'Urine routine examination', 'Appearance', '', 'Visual'),
('URINE', 'Urine routine examination', 'Colour', '', 'Visual'),
('URINE', 'Urine routine examination', 'Protein', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Glucose', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Ketones', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Blood', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Nitrite', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Leukocyte esterase', '', 'Reagent strip'),
('URINE', 'Urine routine examination', 'Microscopy', '', 'Microscopy'),
('STOOL', 'Stool routine examination', 'Colour', '', 'Physical examination'),
('STOOL', 'Stool routine examination', 'Consistency', '', 'Physical examination'),
('STOOL', 'Stool routine examination', 'Occult blood', '', 'Immunochemical'),
('STOOL', 'Stool routine examination', 'Ova and parasites', '', 'Microscopy'),
('STOOL', 'Stool routine examination', 'Microscopy', '', 'Microscopy'),
('WIDAL', 'Widal agglutination titres', 'S. Typhi O', '', 'Agglutination'),
('WIDAL', 'Widal agglutination titres', 'S. Typhi H', '', 'Agglutination'),
('WIDAL', 'Widal agglutination titres', 'S. Paratyphi AH', '', 'Agglutination'),
('WIDAL', 'Widal agglutination titres', 'S. Paratyphi BH', '', 'Agglutination'),
('HBSAG', 'Hepatitis B surface antigen', 'HBsAg', '', 'Immunoassay'),
('MALARIA', 'Malaria parasite examination', 'Malaria parasites', '', 'Microscopy'),
('DENGUE_NS1', 'Dengue NS1 antigen', 'Dengue NS1', '', 'Immunoassay'),
('DENGUE_IGG', 'Dengue IgG antibody', 'Dengue IGG', '', 'Immunoassay'),
('DENGUE_IGM', 'Dengue IgM antibody', 'Dengue IGM', '', 'Immunoassay'),
('CRP', 'C-reactive protein', 'CRP', 'mg/dL', 'Immunoturbidimetry'),
('RA', 'Rheumatoid factor', 'Rheumatoid factor', 'IU/mL', 'Immunoturbidimetry'),
('ASO', 'Antistreptolysin O', 'ASO', 'IU/mL', 'Immunoturbidimetry'),
('URIC_ACID', 'Uric acid', 'Uric acid', 'mg/dL', 'Uricase'),
('CALCIUM', 'Calcium — total', 'Calcium', 'mg/dL', 'Colorimetric'),
('ELECTROLYTES', 'Electrolytes', 'Sodium', 'mmol/L', 'Ion-selective electrode'),
('ELECTROLYTES', 'Electrolytes', 'Potassium', 'mmol/L', 'Ion-selective electrode'),
('ELECTROLYTES', 'Electrolytes', 'Chloride', 'mmol/L', 'Ion-selective electrode'),
('ELECTROLYTES', 'Electrolytes', 'Bicarbonate', 'mmol/L', 'Enzymatic'),
('VIT_D', 'Vitamin D (25-hydroxy)', 'Vitamin D (25-OH)', 'ng/mL', 'Immunoassay'),
('VIT_B12', 'Vitamin B12', 'Vitamin B12', 'pg/mL', 'Immunoassay'),
('SEMEN', 'Semen analysis', 'Volume', 'mL', 'Physical examination'),
('SEMEN', 'Semen analysis', 'Sperm concentration', 'million/mL', 'Microscopy'),
('SEMEN', 'Semen analysis', 'Total sperm number', 'million/ejaculate', 'Calculated'),
('SEMEN', 'Semen analysis', 'Progressive motility', '%', 'Microscopy'),
('SEMEN', 'Semen analysis', 'Total motility', '%', 'Microscopy'),
('SEMEN', 'Semen analysis', 'Vitality', '%', 'Microscopy'),
('SEMEN', 'Semen analysis', 'Normal morphology', '%', 'Microscopy'),
('SEMEN', 'Semen analysis', 'Appearance', '', 'Physical examination')
) AS v(code,test_name,parameter_name,unit,method)
WHERE p.test_id=t.id AND t.code=v.code AND t.name=v.test_name AND p.name=v.parameter_name
  AND p.unit=v.unit AND p.method IS NULL AND COALESCE(t.method,'')='';
