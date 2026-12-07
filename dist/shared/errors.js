"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CmcpError = exports.ErrorCode = void 0;
exports.toSafeError = toSafeError;
var ErrorCode;
(function (ErrorCode) {
    ErrorCode[ErrorCode["Unauthorized"] = -32001] = "Unauthorized";
    ErrorCode[ErrorCode["Forbidden"] = -32002] = "Forbidden";
    ErrorCode[ErrorCode["NotFound"] = -32003] = "NotFound";
    ErrorCode[ErrorCode["Internal"] = -32099] = "Internal";
})(ErrorCode || (exports.ErrorCode = ErrorCode = {}));
class CmcpError extends Error {
    constructor(code, message, cause) {
        super(message);
        this.code = code;
        this.cause = cause;
        this.name = 'CmcpError';
    }
}
exports.CmcpError = CmcpError;
function toSafeError(error) {
    if (error instanceof CmcpError) {
        return { code: error.code, message: error.message };
    }
    if (error instanceof Error) {
        return { code: ErrorCode.Internal, message: error.message };
    }
    return { code: ErrorCode.Internal, message: String(error) };
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXJyb3JzLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc291cmNlL3NoYXJlZC9lcnJvcnMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7O0FBa0JBLGtDQVFDO0FBMUJELElBQVksU0FLWDtBQUxELFdBQVksU0FBUztJQUNqQiw4REFBcUIsQ0FBQTtJQUNyQix3REFBa0IsQ0FBQTtJQUNsQixzREFBaUIsQ0FBQTtJQUNqQixzREFBaUIsQ0FBQTtBQUNyQixDQUFDLEVBTFcsU0FBUyx5QkFBVCxTQUFTLFFBS3BCO0FBRUQsTUFBYSxTQUFVLFNBQVEsS0FBSztJQUNoQyxZQUNvQixJQUFlLEVBQy9CLE9BQWUsRUFDQyxLQUFlO1FBRS9CLEtBQUssQ0FBQyxPQUFPLENBQUMsQ0FBQztRQUpDLFNBQUksR0FBSixJQUFJLENBQVc7UUFFZixVQUFLLEdBQUwsS0FBSyxDQUFVO1FBRy9CLElBQUksQ0FBQyxJQUFJLEdBQUcsV0FBVyxDQUFDO0lBQzVCLENBQUM7Q0FDSjtBQVRELDhCQVNDO0FBRUQsU0FBZ0IsV0FBVyxDQUFDLEtBQWM7SUFDdEMsSUFBSSxLQUFLLFlBQVksU0FBUyxFQUFFLENBQUM7UUFDN0IsT0FBTyxFQUFFLElBQUksRUFBRSxLQUFLLENBQUMsSUFBSSxFQUFFLE9BQU8sRUFBRSxLQUFLLENBQUMsT0FBTyxFQUFFLENBQUM7SUFDeEQsQ0FBQztJQUNELElBQUksS0FBSyxZQUFZLEtBQUssRUFBRSxDQUFDO1FBQ3pCLE9BQU8sRUFBRSxJQUFJLEVBQUUsU0FBUyxDQUFDLFFBQVEsRUFBRSxPQUFPLEVBQUUsS0FBSyxDQUFDLE9BQU8sRUFBRSxDQUFDO0lBQ2hFLENBQUM7SUFDRCxPQUFPLEVBQUUsSUFBSSxFQUFFLFNBQVMsQ0FBQyxRQUFRLEVBQUUsT0FBTyxFQUFFLE1BQU0sQ0FBQyxLQUFLLENBQUMsRUFBRSxDQUFDO0FBQ2hFLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJleHBvcnQgZW51bSBFcnJvckNvZGUge1xuICAgIFVuYXV0aG9yaXplZCA9IC0zMjAwMSxcbiAgICBGb3JiaWRkZW4gPSAtMzIwMDIsXG4gICAgTm90Rm91bmQgPSAtMzIwMDMsXG4gICAgSW50ZXJuYWwgPSAtMzIwOTksXG59XG5cbmV4cG9ydCBjbGFzcyBDbWNwRXJyb3IgZXh0ZW5kcyBFcnJvciB7XG4gICAgY29uc3RydWN0b3IoXG4gICAgICAgIHB1YmxpYyByZWFkb25seSBjb2RlOiBFcnJvckNvZGUsXG4gICAgICAgIG1lc3NhZ2U6IHN0cmluZyxcbiAgICAgICAgcHVibGljIHJlYWRvbmx5IGNhdXNlPzogdW5rbm93bixcbiAgICApIHtcbiAgICAgICAgc3VwZXIobWVzc2FnZSk7XG4gICAgICAgIHRoaXMubmFtZSA9ICdDbWNwRXJyb3InO1xuICAgIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHRvU2FmZUVycm9yKGVycm9yOiB1bmtub3duKTogeyBjb2RlOiBudW1iZXI7IG1lc3NhZ2U6IHN0cmluZyB9IHtcbiAgICBpZiAoZXJyb3IgaW5zdGFuY2VvZiBDbWNwRXJyb3IpIHtcbiAgICAgICAgcmV0dXJuIHsgY29kZTogZXJyb3IuY29kZSwgbWVzc2FnZTogZXJyb3IubWVzc2FnZSB9O1xuICAgIH1cbiAgICBpZiAoZXJyb3IgaW5zdGFuY2VvZiBFcnJvcikge1xuICAgICAgICByZXR1cm4geyBjb2RlOiBFcnJvckNvZGUuSW50ZXJuYWwsIG1lc3NhZ2U6IGVycm9yLm1lc3NhZ2UgfTtcbiAgICB9XG4gICAgcmV0dXJuIHsgY29kZTogRXJyb3JDb2RlLkludGVybmFsLCBtZXNzYWdlOiBTdHJpbmcoZXJyb3IpIH07XG59XG4iXX0=