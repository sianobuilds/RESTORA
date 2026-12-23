/** Replace this adapter when an approved external terminal/PG is integrated. */
export type PaymentMethod='카드 시뮬레이션'|'현금';
export type PaymentRequest={orderId:string;method:PaymentMethod;amount:number};
export interface PaymentGateway {
 authorize(input:PaymentRequest):{method:PaymentMethod;amount:number;status:'결제 완료'};
 refund(input:{paymentId:string;amount:number;kind:'결제 취소'|'환불'}):{status:'승인'};

}
export const demoPaymentGateway:PaymentGateway={
 authorize:input=>({method:input.method,amount:input.amount,status:'결제 완료'}),
 refund:()=>({status:'승인'}),
};
