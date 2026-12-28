SELECT set_config('app.platform','on',true);
ALTER TABLE test_parameters ADD COLUMN IF NOT EXISTS validation_edited boolean NOT NULL DEFAULT false;
-- Before the marker existed, catalogue create/edit/import actions were audited.
UPDATE test_parameters p SET validation_edited=true WHERE EXISTS (
  SELECT 1 FROM audit_log a WHERE a.lab_id=p.lab_id AND a.entity_id=p.id::text
  AND a.action IN ('parameter.created','parameter.updated','parameter.result_type_imported'));
UPDATE test_parameters p SET possible_min=d.lo,possible_max=d.hi
FROM tests t, (VALUES
('CBC','RBC count','million/µL',0.3,10),
('CBC','MCV','fL',30,200),
('CBC','MCH','pg',5,60),
('CBC','MCHC','g/dL',15,50),
('ESR','ESR','mm/hour',0,200),
('LFT','ALT','U/L',0,10000),
('LFT','AST','U/L',0,10000),
('LFT','Alkaline phosphatase','U/L',0,5000),
('LFT','Total protein','g/dL',1,15),
('LFT','Albumin','g/dL',0.5,8),
('LFT','Globulin','g/dL',0,10),
('KFT','Blood urea nitrogen','mg/dL',1,300),
('KFT','Uric acid','mg/dL',0.5,30),
('URIC_ACID','Uric acid','mg/dL',0.5,30),
('LIPID','Triglycerides','mg/dL',10,10000),
('LIPID','HDL cholesterol','mg/dL',5,200),
('LIPID','LDL cholesterol','mg/dL',0,1000),
('THYROID','Total T3','ng/dL',10,1000),
('THYROID','Total T4','µg/dL',0,40),
('CRP','CRP','mg/dL',0,100),
('RA','Rheumatoid factor','IU/mL',0,2000),
('ASO','ASO','IU/mL',0,5000),
('CALCIUM','Calcium','mg/dL',2,20),
('ELECTROLYTES','Chloride','mmol/L',50,160),
('ELECTROLYTES','Bicarbonate','mmol/L',2,60),
('VIT_D','Vitamin D (25-OH)','ng/mL',1,300),
('VIT_B12','Vitamin B12','pg/mL',50,5000),
('SEMEN','Volume','mL',0,20),
('SEMEN','Sperm concentration','million/mL',0,1000),
('SEMEN','Total sperm number','million/ejaculate',0,3000)
) d(code,name,unit,lo,hi)
WHERE t.id=p.test_id AND t.lab_id=p.lab_id AND t.code=d.code AND p.name=d.name AND p.unit=d.unit
AND p.validation_initialized AND NOT p.validation_edited AND p.kind='numeric'
AND p.possible_max IS NULL AND p.possible_min=0;
