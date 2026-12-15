-- Each assigned worker gets one task per request (project). Tasks are created and archived by assignment changes.
-- Run once on databases created before this change. Fresh databases get these objects from schema.sql directly.

ALTER TABLE project_tasks
  ADD COLUMN worker_id BIGINT UNSIGNED NULL AFTER expertise_id,
  ADD UNIQUE KEY uq_project_tasks_request_worker (request_id, worker_id),
  ADD CONSTRAINT fk_project_tasks_worker
    FOREIGN KEY (worker_id) REFERENCES workers(id)
    ON UPDATE CASCADE ON DELETE SET NULL;

-- Backfill tasks for assignments that already exist.
INSERT INTO project_tasks (request_id, worker_id, expertise_id, title, estimated_cost, contract_amount)
SELECT DISTINCT a.request_id, a.worker_id, r.expertise_id, w.name, 0, 0
FROM assignments a
JOIN requests r ON r.id = a.request_id
JOIN workers w ON w.id = a.worker_id
WHERE NOT EXISTS (
  SELECT 1 FROM project_tasks pt WHERE pt.request_id = a.request_id AND pt.worker_id = a.worker_id
);
