ALTER TABLE public.cases
  ADD COLUMN branch text NOT NULL DEFAULT '',
  ADD COLUMN department text NOT NULL DEFAULT '',
  ADD COLUMN consult_lawyer text NOT NULL DEFAULT '',
  ADD COLUMN remark text NOT NULL DEFAULT '';
UPDATE public.cases SET consult_lawyer = (SELECT lawyer_name FROM public.app_settings WHERE id = 1) WHERE consult_lawyer = '';