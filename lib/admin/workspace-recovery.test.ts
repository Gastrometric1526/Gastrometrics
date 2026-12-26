import { describe, expect, it } from "vitest"
import { normalizeWorkspaceRecovery, remainingRecoveryTime } from "./workspace-recovery"
const accountId="11111111-1111-1111-1111-111111111111",point={id:"22222222-2222-2222-2222-222222222222",createdAt:"2026-12-26T09:00:00Z",settingsWipeConfirmedAt:"2026-12-26T09:00:01Z",expiresAt:"2027-01-09T09:00:00Z",restoredAt:null,restoredByAdmin:null}
const good={accountId,serverNow:"2026-12-26T10:00:00Z",state:"available",point,accountDeletion:null}
describe("verified metadata only",()=>{
  it("accepts independent states and doesn't invent expiration",()=>{
    expect(normalizeWorkspaceRecovery(good,accountId,true)?.state).toBe("available")
    expect(normalizeWorkspaceRecovery({...good,state:"conflict"},accountId,false)?.state).toBe("conflict")
    expect(normalizeWorkspaceRecovery({...good,state:"none",point:null},accountId,false)?.state).toBe("none")
    expect(normalizeWorkspaceRecovery({...good,state:"expired",serverNow:point.expiresAt},accountId,false)?.state).toBe("expired")
    expect(normalizeWorkspaceRecovery({...good,state:"restored",point:{...point,restoredAt:good.serverNow,restoredByAdmin:"owner@test.example"}},accountId,false)?.state).toBe("restored")
  })
  it("rejects mismatched account, malformed date, invalid or inconsistent state",()=>{
    for(const raw of [{...good,accountId:point.id},{...good,serverNow:"bad"},{...good,state:"unknown"},{...good,state:"none"},{...good,state:"expired"},{...good,state:"restored"},{...good,serverNow:point.expiresAt},{...good,point:{...point,id:"x"}},{...good,accountDeletion:{requestedAt:"2026-12-26T09:00:00Z",purgeAt:"2027-01-25T09:00:00Z"}}])
      expect(normalizeWorkspaceRecovery(raw,accountId,true)).toBeNull()
  })
  it("counts from authoritative server time, never negative",()=>{
    expect(remainingRecoveryTime(point.expiresAt,Date.parse(good.serverNow))).toEqual({days:13,hours:23,minutes:0})
    expect(remainingRecoveryTime(point.expiresAt,Date.parse(point.expiresAt)+1000)).toEqual({days:0,hours:0,minutes:0})
  })
})
