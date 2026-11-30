import { z } from 'zod';

export const productSchema = z.object({
  name: z.string().min(2, 'Product name must be at least 2 characters').max(255),
  sku: z.string().min(2, 'SKU must be at least 2 characters').max(100).regex(/^[A-Za-z0-9-_.]+$/, 'SKU may only contain letters, numbers, hyphens, and dots'),
  barcode: z.string().max(100).optional().or(z.literal('')),
  description: z.string().max(2000).optional().or(z.literal('')),
  category_id: z.string().optional().or(z.literal('')),
  supplier_id: z.string().optional().or(z.literal('')),
  location_id: z.string().optional().or(z.literal('')),
  unit: z.string().min(1, 'Unit is required (e.g. units, pcs, kg, boxes)'),
  cost: z.coerce.number().min(0, 'Cost must be 0 or greater'),
  selling_price: z.coerce.number().min(0, 'Selling price must be 0 or greater'),
  quantity: z.coerce.number().multipleOf(0.001, 'Quantity supports up to three decimal places').min(0, 'Quantity must be 0 or greater').max(999999999.999),
  reorder_level: z.coerce.number().int().min(0, 'Reorder level must be 0 or greater'),
  reorder_quantity: z.coerce.number().int().min(1, 'Reorder quantity must be at least 1'),
  status: z.enum(['active', 'archived', 'discontinued']),
  image_url: z.string().url('Must be a valid URL').optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
  initial_stock_reference: z.string().max(150).optional().or(z.literal('')),
  inventory_change_reason: z.string().max(500).optional().or(z.literal('')),
});

export type ProductFormData = z.infer<typeof productSchema>;

export const stockMovementSchema = z.object({
  product_id: z.string().min(1, 'Product is required'),
  movement_type: z.enum(['stock_in', 'stock_out', 'adjustment', 'transfer', 'return', 'damaged', 'lost']),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  location_id: z.string().optional().or(z.literal('')),
  destination_location_id: z.string().optional().or(z.literal('')),
  reason: z.string().min(3, 'Reason must be at least 3 characters').max(500),
  reference: z.string().max(150).optional().or(z.literal('')),
});

export type StockMovementFormData = z.infer<typeof stockMovementSchema>;

export const categorySchema = z.object({
  name: z.string().min(2, 'Category name must be at least 2 characters').max(150),
  description: z.string().max(500).optional().or(z.literal('')),
});

export type CategoryFormData = z.infer<typeof categorySchema>;

export const supplierSchema = z.object({
  name: z.string().min(2, 'Supplier name must be at least 2 characters').max(200),
  contact_name: z.string().max(150).optional().or(z.literal('')),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().max(50).optional().or(z.literal('')),
  website: z.string().url('Must be a valid URL (include https://)').optional().or(z.literal('')),
  address: z.string().max(500).optional().or(z.literal('')),
  notes: z.string().max(1000).optional().or(z.literal('')),
});

export type SupplierFormData = z.infer<typeof supplierSchema>;

export const locationSchema = z.object({
  name: z.string().min(2, 'Location name is required').max(150),
  code: z.string().min(2, 'Location code is required (e.g. WH-01)').max(50).regex(/^[A-Za-z0-9-_]+$/, 'Code can only contain letters, numbers, and hyphens'),
  address: z.string().max(500).optional().or(z.literal('')),
  description: z.string().max(500).optional().or(z.literal('')),
});

export type LocationFormData = z.infer<typeof locationSchema>;

export const contactSchema = z.object({
  name: z.string().min(2, 'Please enter your name'),
  email: z.string().email('Please enter a valid email address'),
  company: z.string().min(2, 'Please enter your organization name'),
  subject: z.string().min(3, 'Subject must be at least 3 characters'),
  message: z.string().min(10, 'Message must be at least 10 characters').max(2000),
});

export type ContactFormData = z.infer<typeof contactSchema>;

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type LoginFormData = z.infer<typeof loginSchema>;
