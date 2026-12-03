-- 0018: free-text details on a task (e.g. what the customer wrote in the web-dev / automation request form)
alter table tasks add column if not exists details text;
notify pgrst, 'reload schema';
