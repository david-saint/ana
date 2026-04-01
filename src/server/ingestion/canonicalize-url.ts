export function canonicalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    
    // Lowercase hostname
    u.hostname = u.hostname.toLowerCase();
    
    // Remove common tracking parameters
    const paramsToRemove = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "utm_id",
      "fbclid",
      "gclid",
      "msclkid",
    ];
    
    paramsToRemove.forEach((param) => u.searchParams.delete(param));
    
    // Sort query params for consistency
    u.searchParams.sort();
    
    // Strip trailing slash except for root
    let result = u.toString();
    if (result.endsWith("/") && u.pathname !== "/") {
      result = result.slice(0, -1);
    }
    
    return result;
  } catch {
    return url;
  }
}
