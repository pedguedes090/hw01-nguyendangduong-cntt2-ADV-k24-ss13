// Đọc thân yêu cầu HTTP. Không bao giờ ném lỗi ra ngoài, để route tự quyết định mã trả về.

// Trả về một trong ba dạng:
// - {empty: true}  thân rỗng
// - {error}        thân không phải JSON hoặc không phải một object
// - {value}        object đã đọc được
export async function readJsonBody(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  if (!raw.trim()) return {empty: true};

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return {error: 'Thân yêu cầu phải là JSON hợp lệ'};
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {error: 'Thân yêu cầu phải là một object JSON'};
  }
  return {value};
}
