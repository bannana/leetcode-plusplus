import { UserDataType } from "../globalState";
import { getUrl } from "../shared";
import { LcAxios, throwIfGraphQLError } from "../utils/httpUtils";

const graphqlStr = `
    query globalData {
        userStatus {
            isPremium
            isVerified
            username
            avatar
            isSignedIn
        }
    }
`;

export const queryUserData = async (): Promise<UserDataType> => {
    const res = await LcAxios(getUrl("userGraphql"), {
        method: "POST",
        data: {
            query: graphqlStr,
            variables: {},
        },
    });
    if (!res.data?.data?.userStatus) {
        throwIfGraphQLError(res.data, "校验登录状态失败");
    }
    return res.data?.data?.userStatus;
};
