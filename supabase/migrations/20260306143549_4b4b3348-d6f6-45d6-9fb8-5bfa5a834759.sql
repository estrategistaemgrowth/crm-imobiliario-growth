
-- Allow admins to delete leads (the existing ALL policy already covers this, but let's also allow delete on related tables)
-- Allow cascade cleanup: admin can delete lead_tasks and lead_assignments for any lead
CREATE POLICY "admin_delete_lead_tasks"
ON public.lead_tasks
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "admin_delete_lead_assignments"
ON public.lead_assignments
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));
