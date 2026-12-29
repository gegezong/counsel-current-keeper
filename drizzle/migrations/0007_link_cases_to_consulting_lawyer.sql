ALTER TABLE public.cases ADD COLUMN consult_lawyer_id uuid REFERENCES public.lawyers(id) ON DELETE SET NULL;
CREATE INDEX cases_consult_lawyer_id_idx ON public.cases(consult_lawyer_id);
COMMENT ON COLUMN public.cases.consult_lawyer_id IS 'Stable lawyer association for current display name; consult_lawyer retains the original or manual name.';
WITH matches AS (
 SELECT c.id AS case_id, l.id AS lawyer_id FROM public.cases c JOIN public.lawyers l ON c.consult_lawyer = l.name
), unique_matches AS (
 SELECT case_id, (array_agg(lawyer_id))[1] AS lawyer_id FROM matches GROUP BY case_id HAVING count(*) = 1
)
UPDATE public.cases c SET consult_lawyer_id = u.lawyer_id FROM unique_matches u WHERE c.id = u.case_id;
WITH matches AS (
 SELECT DISTINCT c.id AS case_id, l.id AS lawyer_id FROM public.cases c JOIN public.mails m ON m.case_id = c.id JOIN public.lawyers l ON
 (m.kind = 'lawyer_reply' AND EXISTS (SELECT 1 FROM unnest(l.emails) e WHERE lower(e) = lower(m.from_email))) OR
 (m.kind = 'employee_request' AND EXISTS (SELECT 1 FROM unnest(l.emails) e JOIN unnest(m.forward_to) recipient ON lower(e) = lower(recipient)))
 WHERE c.consult_lawyer_id IS NULL
), unique_matches AS (
 SELECT case_id, (array_agg(lawyer_id))[1] AS lawyer_id FROM matches GROUP BY case_id HAVING count(*) = 1
)
UPDATE public.cases c SET consult_lawyer_id = u.lawyer_id FROM unique_matches u WHERE c.id = u.case_id;