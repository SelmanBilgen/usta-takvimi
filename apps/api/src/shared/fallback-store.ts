import { dbPool } from "./db/pool.js";
import { isProduction } from "./config.js";

export interface FallbackClient {
  id: number;
  company_or_name: string;
  contact_info: { phone?: string; email?: string } | null;
}

export interface FallbackAccount {
  id: number;
  client_id: number;
  email: string;
  password_hash: string;
}

export interface FallbackWorkerAccount {
  id: number;
  worker_id: number;
  email: string;
  password_hash: string;
}

export interface FallbackWorkUpdate {
  assignment_id: number;
  worker_id: number;
  status: "IN_PROGRESS" | "COMPLETED";
  work_description: string;
  updated_at: string;
  completed_at: string | null;
}

export interface FallbackReview {
  request_id: number;
  client_id: number;
  rating: number;
  comment: string;
  created_at: string;
}

export interface FallbackWorker {
  id: number;
  name: string;
  expertise_id: number;
  daily_status: "ACTIVE" | "INACTIVE";
  phone?: string | null;
  email?: string | null;
  bio?: string | null;
  image_url?: string | null;
}

export interface FallbackExpertise {
  id: number;
  name: string;
  description: string;
  image_url: string;
}

export interface FallbackRequest {
  id: number;
  client_id: number;
  expertise_id: number;
  start_date: string;
  end_date: string;
  status: "PENDING" | "ASSIGNED" | "COMPLETED" | "CANCELED";
  description?: string | null;
  estimated_worker_count: number;
  estimated_cost: number;
  contract_total: number;
  archived_at: string | null;
  created_at?: string;
}

export interface FallbackAssignment {
  id: number;
  request_id: number;
  worker_id: number;
  assignment_date: string;
}

export interface FallbackProjectTask {
  id: number;
  request_id: number;
  expertise_id: number | null;
  worker_id: number | null;
  title: string;
  estimated_cost: number;
  contract_amount: number;
  daily_rate: number;
  material_budget: number;
  status: "OPEN" | "COMPLETED";
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
}

export interface FallbackFinanceTransaction {
  id: number;
  direction: "INCOME" | "EXPENSE";
  request_id: number;
  task_id: number | null;
  worker_id: number | null;
  paid_by: "COMPANY" | "WORKER";
  payment_method: "CASH" | "BANK_TRANSFER" | "CARD";
  vat_rate: 0 | 1 | 10 | 20;
  gross_amount: number;
  vat_amount: number;
  net_amount: number;
  description: string | null;
  receipt_url: string | null;
  source: "ADMIN" | "WORKER" | "CUSTOMER";
  needs_review: boolean;
  is_wage?: boolean;
  document_status: "PENDING" | "DOCUMENTED" | "MISSING" | "UNKNOWN";
  document_type: "INVOICE" | "RECEIPT" | "BANK_RECEIPT" | "OTHER" | "NONE";
  vat_recoverable: boolean;
  transaction_date: string;
  reimbursed_at: string | null;
  reimbursement_method?: "CASH" | "BANK_TRANSFER" | null;
  archived_at: string | null;
  created_at: string;
}

export interface FallbackCashMovement {
  id: number;
  movement_type: "OPENING_BALANCE" | "OTHER_INCOME" | "OTHER_EXPENSE" | "TRANSFER";
  account: "CASH" | "HAND_CASH" | "BANK";
  destination_account: "CASH" | "BANK" | null;
  gross_amount: number;
  net_amount: number;
  vat_rate: 0 | 1 | 10 | 20;
  vat_amount: number;
  vat_recoverable: boolean;
  document_status: "PENDING" | "DOCUMENTED" | "MISSING" | "UNKNOWN";
  document_type: "INVOICE" | "RECEIPT" | "BANK_RECEIPT" | "OTHER" | "NONE";
  description: string;
  receipt_url: string | null;
  movement_date: string;
  archived_at: string | null;
  created_at: string;
}

export const fallbackState = {
  clients: [
    { id: 1, company_or_name: "Akar Yapi", contact_info: { phone: "+90 555 111 2233", email: "info@akaryapi.com" } },
    { id: 2, company_or_name: "Deniz Insaat", contact_info: { phone: "+90 555 444 5566", email: "iletisim@denizinsaat.com" } },
    { id: 3, company_or_name: "Gulbahar Proje", contact_info: { phone: "+90 555 777 8899", email: "yapi@gulbaharproje.com" } }
  ] as FallbackClient[],
  accounts: [] as FallbackAccount[],
  workerAccounts: [] as FallbackWorkerAccount[],
  workers: [
    { id: 1, name: "Murat K.", expertise_id: 1, daily_status: "ACTIVE" },
    { id: 2, name: "Ali T.", expertise_id: 1, daily_status: "ACTIVE" },
    { id: 3, name: "Caner Y.", expertise_id: 2, daily_status: "ACTIVE" },
    { id: 4, name: "Emre S.", expertise_id: 2, daily_status: "INACTIVE" },
    { id: 5, name: "Baran D.", expertise_id: 3, daily_status: "ACTIVE" },
    { id: 6, name: "Kubilay C.", expertise_id: 3, daily_status: "ACTIVE" }
  ] as FallbackWorker[],
  expertises: [
    { id: 1, name: "Boyacı", description: "İç ve dış cephe boya uygulamaları.", image_url: "https://images.unsplash.com/photo-1562259949-e8e7689d7828?auto=format&fit=crop&w=900&q=85" },
    { id: 2, name: "Tesisatçı", description: "Su tesisatı, bakım ve yenileme işleri.", image_url: "https://images.unsplash.com/photo-1607472586893-edb57bdc0e39?auto=format&fit=crop&w=900&q=85" },
    { id: 3, name: "Elektrikçi", description: "Elektrik tesisatı ve güvenli montaj işleri.", image_url: "https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=900&q=85" }
  ] as FallbackExpertise[],
  requests: [
    { id: 1, client_id: 1, expertise_id: 3, start_date: "2026-10-15", end_date: "2026-10-18", status: "PENDING", description: "Konut projesinde elektrik kurulumu ihtiyacı.", estimated_worker_count: 2, estimated_cost: 18000, contract_total: 42000, archived_at: null },
    { id: 2, client_id: 2, expertise_id: 2, start_date: "2026-10-16", end_date: "2026-10-17", status: "PENDING", description: "Su tesisatı bakım ve tadilat çalışması.", estimated_worker_count: 1, estimated_cost: 4000, contract_total: 9500, archived_at: null },
    { id: 3, client_id: 3, expertise_id: 1, start_date: "2026-10-20", end_date: "2026-10-22", status: "PENDING", description: "Fasat duvar ve iç cephe boyama", estimated_worker_count: 3, estimated_cost: 12000, contract_total: 28000, archived_at: null }
  ] as FallbackRequest[],
  assignments: [
    { id: 1, request_id: 1, worker_id: 5, assignment_date: "2026-10-15" },
    { id: 2, request_id: 1, worker_id: 6, assignment_date: "2026-10-17" }
  ] as FallbackAssignment[],
  workUpdates: [] as FallbackWorkUpdate[],
  reviews: [] as FallbackReview[],
  projectTasks: [
    { id: 1, request_id: 1, expertise_id: 3, worker_id: null, title: "Pano ve kablo tesisatı",     estimated_cost: 9000, contract_amount: 21000, daily_rate: 0, material_budget: 0, status: "OPEN", completed_at: null, archived_at: null, created_at: "2026-10-01T09:00:00.000Z" },
    { id: 2, request_id: 1, expertise_id: 3, worker_id: null, title: "Aydınlatma montajı",     estimated_cost: 9000, contract_amount: 21000, daily_rate: 0, material_budget: 0, status: "OPEN", completed_at: null, archived_at: null, created_at: "2026-10-01T09:00:00.000Z" },
    { id: 3, request_id: 3, expertise_id: 1, worker_id: null, title: "Dış cephe boyama", estimated_cost: 12000, contract_amount: 28000, daily_rate: 0, material_budget: 0, status: "OPEN", completed_at: null, archived_at: null, created_at: "2026-10-01T09:00:00.000Z" }
  ] as FallbackProjectTask[],
  financeTransactions: [
    { id: 1, direction: "INCOME", request_id: 1, task_id: null, worker_id: null, paid_by: "COMPANY", payment_method: "BANK_TRANSFER", vat_rate: 20, gross_amount: 12000, vat_amount: 2000, net_amount: 10000, description: "Avans ödemesi", receipt_url: null, source: "ADMIN", needs_review: false, transaction_date: "2026-10-05", reimbursed_at: null, archived_at: null, created_at: "2026-10-05T10:00:00.000Z" },
    { id: 2, direction: "INCOME", request_id: 3, task_id: null, worker_id: null, paid_by: "COMPANY", payment_method: "CASH", vat_rate: 20, gross_amount: 6000, vat_amount: 1000, net_amount: 5000, description: "Elden alınan avans", receipt_url: null, source: "ADMIN", needs_review: false, transaction_date: "2026-10-06", reimbursed_at: null, archived_at: null, created_at: "2026-10-06T10:00:00.000Z" },
    { id: 3, direction: "EXPENSE", request_id: 1, task_id: 1, worker_id: 5, paid_by: "WORKER", payment_method: "CASH", vat_rate: 0, gross_amount: 850, vat_amount: 0, net_amount: 850, description: "Kablo ve klemens", receipt_url: null, source: "WORKER", needs_review: true, transaction_date: "2026-10-15", reimbursed_at: null, archived_at: null, created_at: "2026-10-15T12:00:00.000Z" }
  ] as FallbackFinanceTransaction[],
  cashMovements: [] as FallbackCashMovement[],
  siteImages: {} as Record<string, string>
};

export async function isDatabaseAvailable(): Promise<boolean> {
  try {
    await dbPool.query("SELECT 1");
    return true;
  } catch (error) {
    // In production an unreachable database must surface as a 503, never as demo data.
    if (isProduction) throw error;
    return false;
  }
}

export function createDateSpan(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  const results: string[] = [];

  for (let cursor = new Date(start); cursor <= end; cursor = new Date(cursor.getTime() + 86400000)) {
    results.push(cursor.toISOString().slice(0, 10));
  }

  return results;
}

export function getNextRequestId(): number {
  return Math.max(0, ...fallbackState.requests.map((request) => request.id)) + 1;
}

export function getNextAssignmentId(): number {
  return Math.max(0, ...fallbackState.assignments.map((assignment) => assignment.id)) + 1;
}
