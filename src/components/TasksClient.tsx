"use client";

import React, { useEffect, useState } from "react";
import { Plus, CheckCircle2, Circle, Trash2 } from "lucide-react";
import { TASK_PRIORITIES } from "@/lib/types";
import { useToast } from "./ToastProvider";

interface Task {
  id: string;
  title: string;
  due_date: string | null;
  priority: string;
  status: string;
  assignee_name: string | null;
  lead_name: string | null;
  client_company: string | null;
}

export function TasksClient() {
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTask, setNewTask] = useState({
    title: "",
    due_date: new Date().toISOString().slice(0, 10),
    priority: "Medium",
    category: "Follow-up",
  });

  async function loadTasks() {
    const res = await fetch("/api/tasks");
    if (res.ok) {
      const data = await res.json();
      setTasks(data.tasks || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadTasks();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newTask),
    });
    if (res.ok) {
      toast("Task added");
      setNewTask({
        title: "",
        due_date: new Date().toISOString().slice(0, 10),
        priority: "Medium",
        category: "Follow-up",
      });
      loadTasks();
    }
  }

  async function toggleStatus(t: Task) {
    const next = t.status === "Done" ? "Todo" : "Done";
    await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    loadTasks();
  }

  async function deleteTask(id: string) {
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    toast("Task removed");
    loadTasks();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Tasks</h1>
        <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
          Follow-ups, meeting preparation, and client deliverables.
        </p>
      </div>

      <form onSubmit={handleCreate} className="mac-group p-3 flex flex-wrap gap-2">
        <input
          required
          placeholder="New task or follow-up..."
          value={newTask.title}
          onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
          className="mac-input flex-1 min-w-[200px]"
        />
        <input
          type="date"
          value={newTask.due_date}
          onChange={(e) => setNewTask({ ...newTask, due_date: e.target.value })}
          className="mac-input"
        />
        <select
          value={newTask.priority}
          onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}
          className="mac-input"
        >
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button type="submit" className="mac-btn-primary">
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </form>

      {loading ? (
        <div className="h-40 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />
      ) : (
        <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {tasks.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-[#86868b]">
              No tasks yet. Add a reminder above.
            </p>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                className="px-4 py-3 flex items-center justify-between gap-3 text-[13px]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    onClick={() => toggleStatus(t)}
                    className="text-[#86868b] hover:text-[#007aff]"
                  >
                    {t.status === "Done" ? (
                      <CheckCircle2 className="h-4 w-4 text-[#007aff]" />
                    ) : (
                      <Circle className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className={`font-medium ${t.status === "Done" ? "line-through text-[#86868b]" : ""}`}>
                      {t.title}
                    </p>
                    <p className="text-[11px] text-[#86868b]">
                      {t.due_date ? `Due ${t.due_date}` : "No due date"}
                      {t.lead_name ? ` · ${t.lead_name}` : ""}
                      {t.client_company ? ` · ${t.client_company}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#98989d]">
                    {t.priority}
                  </span>
                  <button
                    onClick={() => deleteTask(t.id)}
                    className="text-[#86868b] hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
