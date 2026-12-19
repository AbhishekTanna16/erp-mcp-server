import { z } from 'zod';

/**
 * The ERP resources this server exposes, one table. Each one gets a list tool and a get tool.
 * Paths and filters follow a typical REST ERP; change them to match yours.
 */
export interface Resource {
  /** Singular name, used in tool names and messages. */
  thing: string;
  /** Plural name, used in tool names. */
  plural: string;
  path: string;
  listDescription: string;
  getDescription: string;
  filters: z.ZodRawShape;
}

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'must be an id');
const q = z.string().max(100).optional().describe('Search text, e.g. part of a name');
const dateFrom = z.iso.date().optional().describe('Only rows dated on or after this day (YYYY-MM-DD)');
const dateTo = z.iso.date().optional().describe('Only rows dated on or before this day (YYYY-MM-DD)');

export const RESOURCES: Resource[] = [
  {
    thing: 'customer', plural: 'customers', path: '/customers',
    listDescription: 'Lists customers. Use it to find a customer by name before looking up their invoices or orders.',
    getDescription: 'Gets one customer with contact details and balance.',
    filters: { q },
  },
  {
    thing: 'product', plural: 'products', path: '/products',
    listDescription: 'Lists products with price and stock on hand.',
    getDescription: 'Gets one product with price, unit and stock on hand.',
    filters: { q },
  },
  {
    thing: 'invoice', plural: 'invoices', path: '/invoices',
    listDescription: 'Lists customer invoices with amount, due date and status. Use status "overdue" to find unpaid invoices past their due date.',
    getDescription: 'Gets one invoice with its lines, totals and payment status.',
    filters: {
      status: z.enum(['draft', 'open', 'paid', 'overdue']).optional(),
      customer_id: id.optional(),
      date_from: dateFrom,
      date_to: dateTo,
    },
  },
  {
    thing: 'order', plural: 'orders', path: '/orders',
    listDescription: 'Lists sales orders with status and total.',
    getDescription: 'Gets one sales order with its lines and status.',
    filters: { status: z.enum(['open', 'shipped', 'cancelled']).optional(), customer_id: id.optional(), date_from: dateFrom, date_to: dateTo },
  },
  {
    thing: 'payment', plural: 'payments', path: '/payments',
    listDescription: 'Lists payments received from customers.',
    getDescription: 'Gets one payment and the invoice it pays.',
    filters: { customer_id: id.optional(), date_from: dateFrom, date_to: dateTo },
  },
  {
    thing: 'supplier', plural: 'suppliers', path: '/suppliers',
    listDescription: 'Lists suppliers with their contact details. Use it to find a supplier by name.',
    getDescription: 'Gets one supplier with contact details.',
    filters: { q },
  },
];

export const ID_SCHEMA = id;
