CREATE TABLE public.staff_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  email text UNIQUE CHECK (email = lower(email)),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR email IS NOT NULL)
);
GRANT ALL ON public.staff_members TO service_role;
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;

INSERT INTO public.staff_members (user_id, email) VALUES
  ('e0f39b6a-7591-419d-8fe3-465fdf0f711d', '1428832782@qq.com'),
  ('b48b5a0a-b0db-465f-95a7-9dbb90a4e335', NULL);

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff_members WHERE user_id = (SELECT auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;

DROP POLICY "Staff read mails" ON public.mails;
DROP POLICY "Staff insert mails" ON public.mails;
DROP POLICY "Staff update mails" ON public.mails;
CREATE POLICY "Staff read mails" ON public.mails FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff insert mails" ON public.mails FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff update mails" ON public.mails FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));

DROP POLICY "Staff read cases" ON public.cases;
DROP POLICY "Staff insert cases" ON public.cases;
DROP POLICY "Staff update cases" ON public.cases;
CREATE POLICY "Staff read cases" ON public.cases FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff insert cases" ON public.cases FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff update cases" ON public.cases FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));

DROP POLICY "Staff read lawyers" ON public.lawyers;
DROP POLICY "Staff insert lawyers" ON public.lawyers;
DROP POLICY "Staff update lawyers" ON public.lawyers;
DROP POLICY "Staff delete lawyers" ON public.lawyers;
CREATE POLICY "Staff read lawyers" ON public.lawyers FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff insert lawyers" ON public.lawyers FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff update lawyers" ON public.lawyers FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff delete lawyers" ON public.lawyers FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

DROP POLICY "Staff read settings" ON public.app_settings;
DROP POLICY "Staff update settings" ON public.app_settings;
CREATE POLICY "Staff read settings" ON public.app_settings FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff update settings" ON public.app_settings FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));