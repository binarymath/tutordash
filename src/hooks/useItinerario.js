import { useQuery } from '@tanstack/react-query';
import { fetchItinerario } from '../services/api';

export const useItinerario = (url) => {
  return useQuery({
    queryKey: ['itinerario', url],
    queryFn: () => fetchItinerario(url, { validateStructure: true }),
    enabled: !!url,
    refetchInterval: 5 * 60 * 1000,
  });
};
