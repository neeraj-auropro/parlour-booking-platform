import { rupees } from '../services/checkService'

export type PackageField = 'name' | 'price' | 'services'
export interface PackageForm {
  name: string
  price: string
  serviceIds: string[]
}
export const EMPTY_PACKAGE: PackageForm = { name: '', price: '', serviceIds: [] }

/**
 * SET-005: every missing or invalid field says what is wrong. A package bundles at least 2 services and costs
 * less than they do one by one, so customers always save (C-028).
 */
export function checkPackage(form: PackageForm, fullPrice: number): Partial<Record<PackageField, string>> {
  const errors: Partial<Record<PackageField, string>> = {}
  const name = form.name.trim()
  if (!name) errors.name = 'Enter a package name.'
  else if (name.length > 60) errors.name = 'Keep it to 60 characters or fewer.'
  if (form.serviceIds.length < 2) errors.services = 'Choose at least 2 services.'
  else if (form.serviceIds.length > 10) errors.services = 'Choose 10 services or fewer.'
  const price = form.price.trim()
  if (!price) errors.price = 'Enter the package price in rupees.'
  else if (!/^\d+$/.test(price) || Number(price) <= 0)
    errors.price = 'The price must be a whole number of rupees above 0.'
  else if (Number(price) > 500000) errors.price = 'Keep the price to ₹5,00,000 or less.'
  else if (!errors.services && Number(price) >= fullPrice)
    errors.price = `The package price must be below the full price (${rupees(fullPrice)}) so customers save.`
  return errors
}
