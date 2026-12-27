import { handleApi } from "../../../../../server/api";

type Params = { params: Promise<{ path: string[] }> };
const handler = async (req: Request, { params }: Params) => handleApi(req, (await params).path);

export { handler as GET, handler as POST, handler as PATCH };
