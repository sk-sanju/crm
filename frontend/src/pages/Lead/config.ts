export const fields = {
  firstName: {
    type: 'string',
    required: true,
  },
  lastName: {
    type: 'string',
    required: true,
  },
  email: {
    type: 'email',
  },
  phone: {
    type: 'phone',
  },
  company: {
    type: 'string',
  },
  jobTitle: {
    type: 'string',
  },
  address: {
    type: 'string',
  },
  country: {
    type: 'country',
  },
  status: {
    type: 'selectWithTranslation',
    options: [
      { value: 'new', label: 'new', color: 'blue' },
      { value: 'reached', label: 'reached', color: 'gold' },
      { value: 'interested', label: 'interested', color: 'cyan' },
      { value: 'purchased', label: 'purchased', color: 'green' },
      { value: 'not interested', label: 'not interested', color: 'default' },
    ],
    defaultValue: 'new',
    renderAsTag: true,
  },
  buyerType: {
    type: 'selectWithTranslation',
    label: 'Buyer Type',
    options: [
      { value: 'retail', label: 'retail', color: 'blue' },
      { value: 'wholesale', label: 'wholesale', color: 'purple' },
    ],
    defaultValue: 'retail',
    renderAsTag: true,
  },
  source: {
    type: 'string',
  },
  notes: {
    type: 'textarea',
  },
  created: {
    type: 'date',
    disableForForm: true,
  },
};
