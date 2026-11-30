import client from './client';

const BASE = '/offices';

export const listOffices = async () => {
  const first = await client.get(BASE);
  const offices = [...(first.data?.data ?? [])];
  for (let page = 2; page <= (first.data?.meta?.totalPages ?? 1); page += 1) {
    const response = await client.get(BASE, { params: { page } });
    offices.push(...(response.data?.data ?? []));
  }
  return offices;
};

export const createOffice = async (payload) => {
  const response = await client.post(BASE, payload);
  return response?.data?.data;
};

export const updateOffice = async (id, payload) => {
  const response = await client.put(`${BASE}/${id}`, payload);
  return response?.data?.data;
};
