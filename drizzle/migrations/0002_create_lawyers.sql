CREATE TABLE public.lawyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  firm text NOT NULL DEFAULT '',
  emails text[] NOT NULL DEFAULT '{}',
  phone text NOT NULL DEFAULT '',
  aliases text[] NOT NULL DEFAULT '{}',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lawyers TO authenticated;
GRANT ALL ON public.lawyers TO service_role;
ALTER TABLE public.lawyers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read lawyers" ON public.lawyers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff insert lawyers" ON public.lawyers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Staff update lawyers" ON public.lawyers FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Staff delete lawyers" ON public.lawyers FOR DELETE TO authenticated USING (true);
INSERT INTO public.lawyers (name, emails, aliases, is_default)
SELECT lawyer_name, lawyer_emails, lawyer_aliases, true FROM public.app_settings
WHERE id = 1 AND cardinality(lawyer_emails) > 0;
COMMENT ON COLUMN public.app_settings.lawyer_name IS 'DEPRECATED: replaced by public.lawyers';
COMMENT ON COLUMN public.app_settings.lawyer_emails IS 'DEPRECATED: replaced by public.lawyers';
COMMENT ON COLUMN public.app_settings.lawyer_aliases IS 'DEPRECATED: replaced by public.lawyers';